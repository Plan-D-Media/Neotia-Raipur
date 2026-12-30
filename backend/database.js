const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const contentStore = require('./lib/content-store');

// data/database.json is the live store for the FILE store (git-ignored). On a fresh clone it
// doesn't exist yet, so it is created from data/database.seed.json: site content only, no
// leads and no accounts.
//
// Phase 1 (21 Dec 2026): when a database is configured the live store is PostgreSQL instead
// (backend/lib/content-store.js), because the Render container's filesystem does not survive
// a restart or redeploy and every CMS edit was being discarded (audit finding C1). The
// in-memory document and all ~47 synchronous readers below are unchanged: only where it is
// loaded from and saved to moved. See reports/cms-phase1-plan.md.
//
// In the PostgreSQL store, data/database.seed.json is BOOTSTRAP ONLY — read on the very first
// boot against an empty content.documents table and never again. Developer content changes
// reach production through tools/content-migrations/, not by editing the seed.
const DB_FILE = path.join(__dirname, '..', 'data', 'database.json');
const SEED_FILE = path.join(__dirname, '..', 'data', 'database.seed.json');

// Preview mode (Vercel review link, or PREVIEW_MODE=true): read-only. The seed is loaded into memory,
// nothing is ever written to disk, and form submissions are logged instead of stored.
const PREVIEW_MODE = !!process.env.VERCEL || process.env.PREVIEW_MODE === 'true';

// PASSWORD_SALT must stay the same once accounts exist, or stored hashes stop matching
function hashPassword(password) {
  return crypto.createHash('sha256').update(password + (process.env.PASSWORD_SALT || '')).digest('hex');
}

class Database {
  constructor() {
    this.data = {
      doctors: [],
      departments: [],
      blogs: [],
      faqs: [],
      appointments: [],
      enquiries: [],
      siteInfo: {},
      pages: [],
      categories: [
        "Homepage",
        "About the Hospital",
        "Departments & Specialities",
        "Doctors & Medical Professionals",
        "Services & Treatments",
        "Patient Information",
        "Appointments & Enquiries",
        "Facilities & Infrastructure",
        "Health Articles & Blogs",
        "News & Updates",
        "Campaign Landing Pages",
        "Contact & Location Pages",
        "Legal & Policy Pages",
        "Other Pages"
      ],
      admins: []
    };
    this.init();
  }

  // The admin account comes from ADMIN_USERNAME / ADMIN_PASSWORD; there is no built-in password.
  // Checked on every boot: when no account has that username (a fresh data file, e.g. a host
  // without a persistent disk) it is created. An existing account is never changed.
  ensureAdmin() {
    if (!Array.isArray(this.data.admins)) this.data.admins = [];
    const username = process.env.ADMIN_USERNAME || 'admin';
    if (this.data.admins.some(a => a.username === username)) return;
    if (!process.env.ADMIN_PASSWORD) {
      console.warn('[Database] No admin account: set ADMIN_PASSWORD (and ADMIN_USERNAME) in .env and restart to create one.');
      return;
    }
    const id = this.data.admins.reduce((max, a) => Math.max(max, Number(a.id) || 0), 0) + 1;
    this.data.admins.push({
      id,
      username,
      passwordHash: hashPassword(process.env.ADMIN_PASSWORD),
      name: 'Hospital Administrator',
      role: 'SuperAdmin'
    });
    console.log(`[Database] Created admin account "${username}" from environment settings.`);
  }

  /** 'postgres' or 'file'. Preview mode is read-only and always serves the seed from memory. */
  storeMode() {
    return PREVIEW_MODE ? 'file' : contentStore.mode();
  }

  init() {
    if (PREVIEW_MODE) {
      const seed = fs.existsSync(SEED_FILE) ? JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')) : {};
      this.data = { ...this.data, ...seed, appointments: [], enquiries: [], admins: [] };
      this.ensureAdmin();
      this.initPages();
      this.initCategories();
      console.log('[Database] Preview mode: content loaded from data/database.seed.json; nothing will be saved.');
      return;
    }
    // PostgreSQL store: the document is fetched by the asynchronous load() below, which
    // server.js awaits before app.listen(), so nothing can read this.data until it is filled.
    // Deliberately no file read and no file write here — Phase 1 adds no disk dependency.
    if (contentStore.isPostgres()) {
      this.loaded = false;
      return;
    }
    if (fs.existsSync(DB_FILE)) {
      try {
        const fileContent = fs.readFileSync(DB_FILE, 'utf8');
        this.data = JSON.parse(fileContent);
        this.ensureAdmin();
        // Ensure pages and categories are initialized
        this.initPages();
        this.initCategories();
        this.save();
        return;
      } catch (e) {
        // Keep the unreadable file instead of overwriting it with the seed
        const keep = DB_FILE.replace(/\.json$/, `.unreadable-${Date.now()}.json`);
        fs.copyFileSync(DB_FILE, keep);
        console.error(`Failed reading existing DB (copied to ${path.basename(keep)}), restoring from seed:`, e);
      }
    }

    // First run: start from the committed seed (Raipur content, empty leads, no accounts)
    if (fs.existsSync(SEED_FILE)) {
      const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
      this.data = { ...this.data, ...seed, appointments: [], enquiries: [], admins: [] };
      console.log('[Database] Created data/database.json from data/database.seed.json');
    } else {
      console.warn('[Database] data/database.seed.json not found: starting with an empty database.');
    }
    this.ensureAdmin();
    this.initPages();
    this.initCategories();
    this.save();
  }

  /*
   * When the site's content was last changed — the sitemap's <lastmod> for CMS-driven pages
   * (30 Dec 2026, client audit point 8).
   *
   * It must be a real, stable date, never the time of the request: a sitemap whose dates move on
   * every crawl teaches a search engine to stop trusting them. With the database it is the
   * document row's updated_at; with the file store it is the file's own modification time; in
   * preview mode it is the seed file's. Every one of those changes only when content changes.
   */
  getContentUpdatedAt() {
    if (this.contentUpdatedAt) return new Date(this.contentUpdatedAt);
    const file = this.isPreview() ? SEED_FILE : DB_FILE;
    try {
      return fs.statSync(file).mtime;
    } catch (e) {
      try {
        return fs.statSync(SEED_FILE).mtime;
      } catch (e2) {
        return null;
      }
    }
  }

  isPreview() {
    return PREVIEW_MODE;
  }

  // Bumped on every save; the search index (lib/search/index.js) rebuilds when it changes
  getVersion() {
    return this.version || 0;
  }

  /**
   * Load the content document from PostgreSQL. Awaited ONCE at boot, before app.listen().
   * A no-op for the file store and in preview mode, where init() has already filled memory.
   *
   * Fails closed: if the store is unreachable or unmigrated this throws and server.js exits,
   * rather than quietly serving the seed as though it were live content — serving substituted
   * content without saying so is the exact failure Phase 1 exists to end.
   */
  async load() {
    if (this.storeMode() !== 'postgres') {
      console.log(`[Database] Content store: file (${PREVIEW_MODE ? 'preview mode, read-only' : 'data/database.json'}).`);
      this.loaded = true;
      return;
    }
    if (!(await contentStore.tablesExist())) {
      throw new Error('content schema is missing: run `npm run db:migrate` (crm/db/migrations/003_content_store.sql) before starting with the PostgreSQL content store');
    }

    const current = await contentStore.load();
    if (current) {
      this.data = current.doc;
      this.dbVersion = current.version;
      this.contentUpdatedAt = current.updatedAt || null;
      console.log(`[Database] Content store: PostgreSQL (loaded version ${this.dbVersion}).`);
    } else {
      // First boot against an empty table: promote the seed into the database, once, loudly.
      const seed = fs.existsSync(SEED_FILE) ? JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')) : {};
      this.data = { ...this.data, ...seed, appointments: [], enquiries: [], admins: [] };
      const { version } = await contentStore.insertInitial(this.data, {
        by: 'bootstrap', note: 'initial seed from data/database.seed.json'
      });
      this.dbVersion = version;
      console.warn('[Database] Content store: PostgreSQL had no document; seeded version 1 from data/database.seed.json.');
    }

    // Same post-load normalisation the file path does, then persist it if it changed anything.
    const before = JSON.stringify(this.data);
    this.ensureAdmin();
    this.initPages();
    this.initCategories();
    this.loaded = true;
    if (JSON.stringify(this.data) !== before) {
      this.save({ by: 'bootstrap', note: 'account and defaults check at start-up' });
      await this.flush();
    }
  }

  /**
   * Record who is making the next save and why. Called once by the admin write helper in
   * server.js, read and cleared by the flush. Safe without a queue because Node runs one
   * request's handler at a time and flush() is serialised: a save is always attributed to the
   * actor set by the handler that caused it.
   */
  setActor({ name, note } = {}) {
    this.actor = { name: name || '', note: note || '' };
  }

  /**
   * Persist the in-memory document.
   *
   * Synchronous on purpose: all 35 internal callers in this file, and every admin route, call
   * db.save() without awaiting. For the file store it writes the file as before. For the
   * PostgreSQL store it queues a write onto a serialised chain and returns; callers that need
   * the write to have committed — every admin route, before it redirects — await db.flush().
   */
  save(meta = null) {
    this.version = (this.version || 0) + 1;
    // 30 Dec 2026 (client audit, point 8): the sitemap's <lastmod> for CMS-driven pages.
    this.contentUpdatedAt = new Date();
    if (PREVIEW_MODE) return;

    if (this.storeMode() === 'file') {
      const dir = path.dirname(DB_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf8');
      return;
    }

    const actor = meta || this.actor || {};
    const by = actor.name || actor.by || 'Hospital Administrator';
    const note = actor.note || '';
    this.actor = null;
    // Snapshot now: the queued write must store the document as it was at this save, not as a
    // later mutation leaves it.
    const snapshot = JSON.parse(JSON.stringify(this.data));

    this.pending = Promise.resolve(this.pending)
      .catch(() => {})
      .then(async () => {
        if (!this.dbVersion) {
          const { version } = await contentStore.insertInitial(snapshot, { by, note });
          this.dbVersion = version;
          return;
        }
        const { version } = await contentStore.write(snapshot, {
          expectVersion: this.dbVersion, by, note
        });
        this.dbVersion = version;
      });
    this.lastWrite = this.pending;
    return this.pending;
  }

  /**
   * Resolves when every queued write has committed, and rethrows a write that failed so the
   * route can tell the user rather than showing "Saved" over a lost edit.
   */
  async flush() {
    const inFlight = this.lastWrite;
    if (!inFlight) return;
    try {
      await inFlight;
    } finally {
      if (this.lastWrite === inFlight) this.lastWrite = null;
    }
  }

  /** Re-read the document from the store, discarding in-memory state. Used after a conflict. */
  async reload() {
    if (this.storeMode() !== 'postgres') return;
    const current = await contentStore.load();
    if (!current) return;
    this.data = current.doc;
    this.dbVersion = current.version;
    this.version = (this.version || 0) + 1;   // make the search index rebuild
  }

  // --- Auth ---
  authenticateAdmin(username, password) {
    const pHash = hashPassword(password);
    return this.data.admins.find(a => a.username === username && a.passwordHash === pHash);
  }

  // --- Doctors ---
  getDoctors(filter = {}) {
    let list = [...this.data.doctors];
    // Round 4: hidden doctors (status "draft") never reach the public site; the admin passes includeHidden
    if (!filter.includeHidden) list = list.filter(d => d.status !== 'draft');
    // Round 22: what the speciality fallback below falls back TO. It must be this list, after the
    // draft filter, not the raw array: falling back to the raw array put hidden doctors into
    // dropdowns, and made the fallback a different length from getDoctors(), which is how callers
    // such as matchedDoctors() in backend/server.js recognise that a fallback happened.
    const everyone = list;
    if (filter.department) list = list.filter(d => Array.isArray(d.departments) && d.departments.includes(filter.department));
    if (filter.speciality) {
      const q = filter.speciality.toLowerCase().trim();
      // a department name: its doctors are the ones mapped to it (doctors[].departments), when any are
      const dept = this.data.departments.find(d => d.name.toLowerCase() === q || d.slug === q);
      if (dept) {
        const mapped = list.filter(d => Array.isArray(d.departments) && d.departments.includes(dept.slug));
        if (mapped.length) return filter.search ? mapped.filter(d => d.name.toLowerCase().includes(filter.search.toLowerCase().trim()) || (d.speciality && d.speciality.toLowerCase().includes(filter.search.toLowerCase().trim()))) : mapped;
      }
      // Generate keywords from department query (ignore common words like 'and', 'sciences', 'care', 'paediatric')
      const stopWords = ['and', '&', 'sciences', 'science', 'care', 'paediatric', 'department', 'in', 'unit'];
      const keywords = q.split(/[\s,&]+/).filter(w => w.length > 2 && !stopWords.includes(w));

      list = list.filter(d => {
        const docSpec = (d.speciality || '').toLowerCase();
        const docName = (d.name || '').toLowerCase();
        const docSlug = (d.slug || '').toLowerCase();
        
        // Direct inclusion
        if (docSpec.includes(q) || docSlug.includes(q)) return true;

        // Keyword matches (e.g. 'cardiac' matches 'cardiology', 'gastroenterology' matches 'gastro')
        for (const kw of keywords) {
          const stem = kw.substring(0, 5);
          if (docSpec.includes(kw) || docSpec.includes(stem)) return true;
        }
        return false;
      });
      // If no exact keyword matched, fallback to all doctors rather than empty dropdown
      if (list.length === 0) {
        list = [...everyone];
      }
    }
    if (filter.search) {
      const q = filter.search.toLowerCase().trim();
      list = list.filter(d => d.name.toLowerCase().includes(q) || (d.speciality && d.speciality.toLowerCase().includes(q)));
    }
    return list;
  }

  getDoctorBySlug(slug) {
    return this.data.doctors.find(d => d.slug === slug);
  }

  getDoctorById(id) {
    return this.data.doctors.find(d => d.id == id);
  }

  saveDoctor(doc) {
    if (doc.id) {
      const idx = this.data.doctors.findIndex(d => d.id == doc.id);
      if (idx !== -1) {
        this.data.doctors[idx] = { ...this.data.doctors[idx], ...doc };
        this.save();
        return this.data.doctors[idx];
      }
    }
    doc.id = this.data.doctors.length ? Math.max(...this.data.doctors.map(d => d.id)) + 1 : 1;
    if (!doc.slug) doc.slug = doc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    this.data.doctors.push(doc);
    this.save();
    return doc;
  }

  deleteDoctor(id) {
    this.data.doctors = this.data.doctors.filter(d => d.id != id);
    this.save();
  }

  // --- Departments ---
  getDepartments() {
    return this.data.departments;
  }

  getDepartmentBySlug(slug) {
    return this.data.departments.find(d => d.slug === slug);
  }

  saveDepartment(dept) {
    if (dept.id) {
      const idx = this.data.departments.findIndex(d => d.id == dept.id);
      if (idx !== -1) {
        this.data.departments[idx] = { ...this.data.departments[idx], ...dept };
        this.save();
        return this.data.departments[idx];
      }
    }
    dept.id = this.data.departments.length ? Math.max(...this.data.departments.map(d => d.id)) + 1 : 1;
    if (!dept.slug) dept.slug = dept.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    this.data.departments.push(dept);
    this.save();
    return dept;
  }

  deleteDepartment(id) {
    this.data.departments = this.data.departments.filter(d => d.id != id);
    this.save();
  }

  // --- Blogs ---
  // Public lists leave out drafts; the admin passes includeDrafts
  getBlogs({ includeDrafts = false } = {}) {
    return includeDrafts ? this.data.blogs : this.data.blogs.filter(b => b.status !== 'draft');
  }

  getBlogBySlug(slug) {
    return this.data.blogs.find(b => b.slug === slug);
  }

  saveBlog(blog) {
    if (blog.id) {
      const idx = this.data.blogs.findIndex(b => b.id == blog.id);
      if (idx !== -1) {
        this.data.blogs[idx] = { ...this.data.blogs[idx], ...blog };
        this.save();
        return this.data.blogs[idx];
      }
    }
    blog.id = this.data.blogs.length ? Math.max(...this.data.blogs.map(b => b.id)) + 1 : 1;
    if (!blog.slug) blog.slug = blog.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    this.data.blogs.push(blog);
    this.save();
    return blog;
  }

  deleteBlog(id) {
    this.data.blogs = this.data.blogs.filter(b => b.id != id);
    this.save();
  }

  // --- Appointments ---
  getAppointments(filter = {}) {
    let list = [...this.data.appointments];
    if (filter.status && filter.status !== 'All') {
      list = list.filter(a => a.status === filter.status);
    }
    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(a => 
        (a.name && a.name.toLowerCase().includes(q)) || 
        (a.phone && a.phone.includes(q)) ||
        (a.doctor_name && a.doctor_name.toLowerCase().includes(q))
      );
    }
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  getAppointmentById(id) {
    return this.data.appointments.find(a => a.id == id);
  }

  createAppointment(appt) {
    if (PREVIEW_MODE) {
      // Same response shape as a real booking, but nothing is stored
      const preview = { ...appt, id: Date.now(), status: 'New', createdAt: new Date().toISOString() };
      console.log('[Preview mode] Appointment not saved:', JSON.stringify(preview));
      return preview;
    }
    appt.id = this.data.appointments.length ? Math.max(...this.data.appointments.map(a => a.id)) + 1 : 1;
    appt.status = appt.status || 'New';
    appt.createdAt = new Date().toISOString();
    this.data.appointments.unshift(appt);
    this.save();
    return appt;
  }

  updateAppointmentStatus(id, status, notes = '') {
    const appt = this.getAppointmentById(id);
    if (appt) {
      appt.status = status;
      if (notes !== undefined) appt.notes = notes;
      this.save();
      return appt;
    }
    return null;
  }

  deleteAppointment(id) {
    this.data.appointments = this.data.appointments.filter(a => a.id != id);
    this.save();
  }

  // --- Enquiries / Callbacks ---
  getEnquiries(filter = {}) {
    let list = [...this.data.enquiries];
    if (filter.status && filter.status !== 'All') {
      list = list.filter(e => e.status === filter.status);
    }
    if (filter.search) {
      const q = filter.search.toLowerCase().trim();
      list = list.filter(e => 
        (e.name && e.name.toLowerCase().includes(q)) || 
        (e.phone && e.phone.includes(q)) ||
        (e.email && e.email.toLowerCase().includes(q)) ||
        (e.department && e.department.toLowerCase().includes(q)) ||
        (e.message && e.message.toLowerCase().includes(q)) ||
        (e.source && e.source.toLowerCase().includes(q))
      );
    }
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  createEnquiry(enq) {
    if (PREVIEW_MODE) {
      const preview = { ...enq, id: Date.now(), status: 'New', createdAt: new Date().toISOString() };
      console.log('[Preview mode] Enquiry not saved:', JSON.stringify(preview));
      return preview;
    }
    enq.id = this.data.enquiries.length ? Math.max(...this.data.enquiries.map(e => e.id)) + 1 : 1;
    enq.status = enq.status || 'New';
    enq.createdAt = new Date().toISOString();
    this.data.enquiries.unshift(enq);
    this.save();
    return enq;
  }

  updateEnquiryStatus(id, status, notes = '') {
    const enq = this.data.enquiries.find(e => e.id == id);
    if (enq) {
      enq.status = status;
      if (notes !== undefined) enq.notes = notes;
      this.save();
      return enq;
    }
    return null;
  }

  deleteEnquiry(id) {
    this.data.enquiries = this.data.enquiries.filter(e => e.id != id);
    this.save();
  }

  // --- Site Info ---
  getSiteInfo() {
    return this.data.siteInfo;
  }

  updateSiteInfo(info) {
    this.data.siteInfo = { ...this.data.siteInfo, ...info };
    this.save();
    return this.data.siteInfo;
  }

  // --- FAQs ---
  getFaqs() {
    return this.data.faqs;
  }

  // --- Campaigns (homepage hero slides + /events). Fields: title, subtitle, image, ctaText, ctaLink,
  // startDate, endDate (YYYY-MM-DD, either may be blank), active (bool), location, description
  getCampaigns() {
    if (!Array.isArray(this.data.campaigns)) this.data.campaigns = [];
    return this.data.campaigns;
  }

  getCampaignById(id) {
    return this.getCampaigns().find(c => c.id == id);
  }

  saveCampaign(campaign) {
    const list = this.getCampaigns();
    const clean = {
      title: String(campaign.title || '').trim(),
      subtitle: String(campaign.subtitle || '').trim(),
      description: String(campaign.description || '').trim(),
      image: String(campaign.image || '').trim(),
      ctaText: String(campaign.ctaText || '').trim(),
      ctaLink: String(campaign.ctaLink || '').trim(),
      startDate: String(campaign.startDate || '').trim(),
      endDate: String(campaign.endDate || '').trim(),
      location: String(campaign.location || '').trim(),
      active: campaign.active === true || campaign.active === '1' || campaign.active === 'on' || campaign.active === 'true'
    };
    if (campaign.id) {
      const idx = list.findIndex(c => c.id == campaign.id);
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...clean, updatedAt: new Date().toISOString() };
        this.save();
        return list[idx];
      }
    }
    const created = { id: list.length ? Math.max(...list.map(c => c.id)) + 1 : 1, ...clean, createdAt: new Date().toISOString() };
    list.push(created);
    this.save();
    return created;
  }

  deleteCampaign(id) {
    this.data.campaigns = this.getCampaigns().filter(c => c.id != id);
    this.save();
  }

  // --- Default "Your care journey" steps for speciality pages (departments[].journey overrides)
  getCareJourney() {
    return Array.isArray(this.data.careJourney) && this.data.careJourney.length ? this.data.careJourney : [];
  }

  // --- Shared blocks on every Round 8 speciality page (contact, heritage, the key-facts band).
  // Written by tools/round8/migrate.js from the client's document; empty until that has run.
  getSharedBlocks() {
    return (this.data.sharedBlocks && typeof this.data.sharedBlocks === 'object') ? this.data.sharedBlocks : null;
  }

  // --- Homepage care slider (Round 3). Fields: image, imageAlt, imageSide, label, heading, text, ctaText, ctaLink
  getHomeSlides() {
    return Array.isArray(this.data.homeSlides) ? this.data.homeSlides : [];
  }

  // --- Awards (homepage "Awards" section, edited at /admin/awards). Array order = display order.
  // Fields: id, name (the award as the source writes it), detail (optional line under it),
  // body (awarding body), year, icon (one of AWARD_ICONS; shown only without an image),
  // image + imageWidth + imageHeight (optional photo: the largest JPEG written by
  // backend/lib/award-images.js; AVIF/WebP/400w siblings sit next to it), imageAlt (optional
  // alt text for the photo; empty = "<name> <year> award", the year left out when the name
  // already holds it), active (bool).
  getAwards() {
    if (!Array.isArray(this.data.awards)) this.data.awards = [];
    return this.data.awards;
  }

  getAwardById(id) {
    return this.getAwards().find(a => a.id == id);
  }

  saveAward(award) {
    const list = this.getAwards();
    const icon = String(award.icon || '').trim();
    const clean = {
      name: String(award.name || '').trim(),
      detail: String(award.detail || '').trim(),
      body: String(award.body || '').trim(),
      year: String(award.year || '').trim(),
      icon: Database.AWARD_ICONS.includes(icon) ? icon : 'award',
      active: award.active === true || award.active === '1' || award.active === 'on' || award.active === 'true'
    };
    if (!clean.name) return null;
    if (award.imageAlt !== undefined) clean.imageAlt = String(award.imageAlt).trim().slice(0, 200);
    // Image: a new upload replaces it, "remove" clears it, otherwise the stored one is kept
    if (award.image) {
      clean.image = String(award.image);
      clean.imageWidth = Number(award.imageWidth) || 0;
      clean.imageHeight = Number(award.imageHeight) || 0;
    } else if (award.removeImage === true || award.removeImage === '1' || award.removeImage === 'on') {
      clean.image = ''; clean.imageWidth = 0; clean.imageHeight = 0;
    }
    if (award.id) {
      const idx = list.findIndex(a => a.id == award.id);
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...clean, updatedAt: new Date().toISOString() };
        this.save();
        return list[idx];
      }
    }
    const created = { id: list.length ? Math.max(...list.map(a => Number(a.id) || 0)) + 1 : 1, ...clean, createdAt: new Date().toISOString() };
    list.push(created);
    this.save();
    return created;
  }

  // Show / hide without editing the award
  setAwardActive(id, active) {
    const a = this.getAwardById(id);
    if (!a) return null;
    a.active = !!active;
    a.updatedAt = new Date().toISOString();
    this.save();
    return a;
  }

  // Reorder: move one place up (-1) or down (+1)
  moveAward(id, step) {
    const list = this.getAwards();
    const i = list.findIndex(a => a.id == id);
    const j = i + (step < 0 ? -1 : 1);
    if (i === -1 || j < 0 || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]];
    this.save();
    return true;
  }

  deleteAward(id) {
    this.data.awards = this.getAwards().filter(a => a.id != id);
    this.save();
  }

  // --- Page Management & CMS ---
  initPages() {
    if (!Array.isArray(this.data.pages)) {
      this.data.pages = [];
    }
  }

  initCategories() {
    const defaultCategories = [
      "Homepage",
      "About the Hospital",
      "Departments & Specialities",
      "Doctors & Medical Professionals",
      "Services & Treatments",
      "Patient Information",
      "Appointments & Enquiries",
      "Facilities & Infrastructure",
      "Health Articles & Blogs",
      "News & Updates",
      "Campaign Landing Pages",
      "Contact & Location Pages",
      "Legal & Policy Pages",
      "Other Pages"
    ];

    if (!this.data.categories || this.data.categories.length === 0) {
      this.data.categories = defaultCategories;
    } else {
      // Ensure all standard categories exist
      defaultCategories.forEach(cat => {
        if (!this.data.categories.includes(cat)) {
          this.data.categories.push(cat);
        }
      });
    }
  }

  getCategories() {
    return this.data.categories || [];
  }

  addCategory(name) {
    if (!name) return false;
    const trimmed = name.trim();
    if (!this.data.categories) this.data.categories = [];
    if (!this.data.categories.includes(trimmed)) {
      this.data.categories.push(trimmed);
      this.save();
      return true;
    }
    return false;
  }

  getPageStats() {
    const pages = this.data.pages || [];
    const now = Date.now();
    const sevenDaysAgo = now - (7 * 24 * 60 * 60 * 1000);

    return {
      total: pages.filter(p => p.status !== 'trashed').length,
      allIncludingTrashed: pages.length,
      published: pages.filter(p => p.status === 'published').length,
      draft: pages.filter(p => p.status === 'draft').length,
      trashed: pages.filter(p => p.status === 'trashed').length,
      scheduled: pages.filter(p => p.status === 'scheduled').length,
      recentlyUpdated: pages.filter(p => {
        const d = new Date(p.lastModified).getTime();
        return !isNaN(d) && d >= sevenDaysAgo;
      }).length
    };
  }

  getPages(filter = {}) {
    let list = [...(this.data.pages || [])];

    // Status filter
    if (filter.status === 'active' || !filter.status) {
      // By default, exclude trashed pages unless explicitly viewing trashed or all
      list = list.filter(p => p.status !== 'trashed');
    } else if (filter.status !== 'all') {
      list = list.filter(p => p.status === filter.status);
    }

    // Category filter
    if (filter.category && filter.category !== 'all' && filter.category !== 'All Categories') {
      list = list.filter(p => p.category === filter.category);
    }

    // Type filter
    if (filter.type && filter.type !== 'all' && filter.type !== 'All Types') {
      list = list.filter(p => p.type === filter.type);
    }

    // Keyword search
    if (filter.search) {
      const q = filter.search.toLowerCase().trim();
      list = list.filter(p => 
        (p.title && p.title.toLowerCase().includes(q)) ||
        (p.slug && p.slug.toLowerCase().includes(q)) ||
        (p.url && p.url.toLowerCase().includes(q)) ||
        (p.seoTitle && p.seoTitle.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.type && p.type.toLowerCase().includes(q)) ||
        (p.id && String(p.id) === q)
      );
    }

    // Sort order
    const sort = filter.sort || 'modified_desc';
    if (sort === 'modified_desc') {
      list.sort((a, b) => new Date(b.lastModified || 0) - new Date(a.lastModified || 0));
    } else if (sort === 'modified_asc') {
      list.sort((a, b) => new Date(a.lastModified || 0) - new Date(b.lastModified || 0));
    } else if (sort === 'title_asc') {
      list.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (sort === 'title_desc') {
      list.sort((a, b) => (b.title || '').localeCompare(a.title || ''));
    }

    return list;
  }

  getPageById(id) {
    return (this.data.pages || []).find(p => p.id == id);
  }

  getPageBySlug(slug) {
    if (!slug) return null;
    const clean = slug.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (clean === 'homepage' || clean === '' || clean === 'home') {
      return (this.data.pages || []).find(p => p.id == 1 || p.slug === 'homepage' || p.url === '/');
    }
    return (this.data.pages || []).find(p => (p.slug || '').toLowerCase() === clean);
  }

  getPageByUrl(url) {
    if (!url) return null;
    // Normalize url: e.g. "/contact/" -> "/contact", "/" -> "/"
    const normalized = url === '/' ? '/' : url.replace(/\/+$/, '');
    if (normalized === '/') {
      return (this.data.pages || []).find(p => p.url === '/' || p.slug === 'homepage' || p.id == 1);
    }
    return (this.data.pages || []).find(p => {
      const pageUrl = p.url === '/' ? '/' : (p.url || ('/' + (p.slug || ''))).replace(/\/+$/, '');
      return pageUrl.toLowerCase() === normalized.toLowerCase();
    });
  }

  savePage(pageData) {
    let page;

    // Normalize status if passed as array or composite string
    let status = pageData.status;
    if (Array.isArray(status)) {
      status = status[status.length - 1];
    }
    if (typeof status === 'string' && status.includes(',')) {
      status = status.split(',').pop().trim();
    }
    if (!status) status = 'published';
    pageData.status = status;

    // Normalize URL and slug for Homepage and other pages
    if (pageData.id == 1 || pageData.slug === 'homepage' || pageData.url === '/') {
      pageData.url = '/';
      pageData.slug = 'homepage';
    } else if (pageData.slug) {
      const cleanSlug = pageData.slug.replace(/^\/+|\/+$/g, '').toLowerCase();
      pageData.slug = cleanSlug;
      if (!pageData.url) {
        pageData.url = `/${cleanSlug}`;
      }
    }

    if (pageData.id) {
      const idx = (this.data.pages || []).findIndex(p => p.id == pageData.id);
      if (idx !== -1) {
        page = this.data.pages[idx];
        // Create revision snapshot before modifying
        if (!page.revisions) page.revisions = [];
        page.revisions.unshift({
          timestamp: new Date().toISOString(),
          author: pageData.lastModifiedBy || 'Hospital Administrator',
          title: page.title,
          heading: page.heading,
          content: page.content,
          seoTitle: page.seoTitle,
          metaDescription: page.metaDescription,
          status: pageData.status,
          note: pageData.changeNote || 'Standard page update'
        });
        if (page.revisions.length > 20) page.revisions = page.revisions.slice(0, 20);

        // Update fields.
        //
        // C2 (21 Dec 2026): only keys the caller actually supplied may overwrite stored values.
        // A partial post — the Publish/Unpublish toggle used to send just {id, status} — leaves
        // the other keys `undefined`, and an explicit `undefined` WINS in an object spread, so
        // `{...page, ...pageData}` was wiping seoTitle, metaDescription, canonicalUrl, indexing,
        // title, slug and content off the page. Stripping `undefined` makes every partial save
        // safe, now and for any future caller.
        //
        // '' is deliberately kept: clearing a field in the editor must still clear it. Only
        // "the form did not mention this field at all" is ignored.
        const given = Object.fromEntries(
          Object.entries(pageData).filter(([, v]) => v !== undefined)
        );
        this.data.pages[idx] = {
          ...page,
          ...given,
          id: page.id, // Preserve integer ID
          url: (page.id == 1 || page.slug === 'homepage' || pageData.url === '/') ? '/' : (pageData.url || page.url || `/${page.slug}`),
          isSystem: page.isSystem !== undefined ? page.isSystem : false,
          lastModified: new Date().toISOString(),
          lastModifiedBy: pageData.lastModifiedBy || 'Hospital Administrator'
        };
        this.save();
        return this.data.pages[idx];
      }
    }

    // Create New Page
    const newId = (this.data.pages || []).length ? Math.max(...this.data.pages.map(p => Number(p.id) || 0)) + 1 : 1;
    let baseSlug = pageData.slug || (pageData.title || 'page').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    let uniqueSlug = baseSlug;
    let count = 1;
    while ((this.data.pages || []).some(p => p.slug === uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${count++}`;
    }

    page = {
      id: newId,
      slug: uniqueSlug,
      title: pageData.title || 'Untitled Page',
      url: pageData.url || `/${uniqueSlug}`,
      category: pageData.category || 'Other Pages',
      type: pageData.type || 'Core Page',
      status: pageData.status || 'draft',
      thumbnail: pageData.thumbnail || '/img/about-img.png',
      heroImage: pageData.heroImage || '/img/about-img.png',
      seoTitle: pageData.seoTitle || pageData.title || '',
      metaDescription: pageData.metaDescription || '',
      canonicalUrl: pageData.canonicalUrl || `/${uniqueSlug}`,
      heading: pageData.heading || pageData.title || '',
      subheading: pageData.subheading || '',
      content: pageData.content || '',
      ctaText: pageData.ctaText || 'Contact Us',
      ctaLink: pageData.ctaLink || '/contact',
      altText: pageData.altText || pageData.title || '',
      indexing: pageData.indexing || 'index, follow',
      lastModified: new Date().toISOString(),
      publishedAt: pageData.status === 'published' ? new Date().toISOString() : null,
      lastModifiedBy: pageData.lastModifiedBy || 'Hospital Administrator',
      isSystem: false,
      revisions: []
    };

    if (!this.data.pages) this.data.pages = [];
    this.data.pages.push(page);
    this.save();
    return page;
  }

  trashPage(id) {
    const page = this.getPageById(id);
    if (!page) return null;
    page.previousStatus = page.status;
    page.status = 'trashed';
    page.trashedAt = new Date().toISOString();
    page.lastModified = new Date().toISOString();
    this.save();
    return page;
  }

  restorePage(id) {
    const page = this.getPageById(id);
    if (!page) return null;
    page.status = page.previousStatus && page.previousStatus !== 'trashed' ? page.previousStatus : 'published';
    delete page.trashedAt;
    delete page.previousStatus;
    page.lastModified = new Date().toISOString();
    this.save();
    return page;
  }

  deletePagePermanent(id) {
    const initialLen = (this.data.pages || []).length;
    this.data.pages = (this.data.pages || []).filter(p => p.id != id);
    if (this.data.pages.length !== initialLen) {
      this.save();
      return true;
    }
    return false;
  }

  clonePage(id) {
    const original = this.getPageById(id);
    if (!original) return null;

    const newId = (this.data.pages || []).length ? Math.max(...this.data.pages.map(p => Number(p.id) || 0)) + 1 : 1;
    const cloneSlug = `${original.slug}-copy-${Math.floor(1000 + Math.random() * 9000)}`;

    const cloned = {
      ...JSON.parse(JSON.stringify(original)),
      id: newId,
      slug: cloneSlug,
      title: `${original.title} (Clone)`,
      url: `/${cloneSlug}`,
      status: 'draft',
      isSystem: false,
      canonicalUrl: `/${cloneSlug}`,
      lastModified: new Date().toISOString(),
      publishedAt: null,
      lastModifiedBy: 'Hospital Administrator',
      revisions: [
        {
          timestamp: new Date().toISOString(),
          author: 'Hospital Administrator',
          title: `${original.title} (Clone)`,
          note: `Cloned from "${original.title}" (ID: ${original.id})`
        }
      ]
    };

    this.data.pages.push(cloned);
    this.save();
    return cloned;
  }

  rewriteRepublishPage(id, rewriteData) {
    const page = this.getPageById(id);
    if (!page) return null;

    if (!page.revisions) page.revisions = [];
    page.revisions.unshift({
      timestamp: new Date().toISOString(),
      author: 'Hospital Administrator',
      title: page.title,
      heading: page.heading,
      content: page.content,
      seoTitle: page.seoTitle,
      metaDescription: page.metaDescription,
      status: page.status,
      note: rewriteData.note || 'Optimized via Rewrite & Republish workspace'
    });

    if (rewriteData.title) page.title = rewriteData.title;
    if (rewriteData.heading) page.heading = rewriteData.heading;
    if (rewriteData.subheading !== undefined) page.subheading = rewriteData.subheading;
    if (rewriteData.content !== undefined) page.content = rewriteData.content;
    if (rewriteData.seoTitle) page.seoTitle = rewriteData.seoTitle;
    if (rewriteData.metaDescription) page.metaDescription = rewriteData.metaDescription;
    if (rewriteData.ctaText) page.ctaText = rewriteData.ctaText;
    if (rewriteData.ctaLink) page.ctaLink = rewriteData.ctaLink;
    if (rewriteData.altText) page.altText = rewriteData.altText;

    if (rewriteData.status) page.status = rewriteData.status;
    else page.status = 'published';

    page.lastModified = new Date().toISOString();
    page.lastModifiedBy = 'Hospital Administrator';
    this.save();
    return page;
  }

  bulkUpdatePages(ids, action, payload = {}) {
    if (!Array.isArray(ids) || ids.length === 0) return 0;
    const idSet = new Set(ids.map(i => String(i)));
    let updatedCount = 0;

    if (action === 'trash') {
      this.data.pages.forEach(p => {
        if (idSet.has(String(p.id)) && p.status !== 'trashed') {
          p.previousStatus = p.status;
          p.status = 'trashed';
          p.trashedAt = new Date().toISOString();
          p.lastModified = new Date().toISOString();
          updatedCount++;
        }
      });
    } else if (action === 'restore') {
      this.data.pages.forEach(p => {
        if (idSet.has(String(p.id)) && p.status === 'trashed') {
          p.status = p.previousStatus || 'published';
          delete p.trashedAt;
          delete p.previousStatus;
          p.lastModified = new Date().toISOString();
          updatedCount++;
        }
      });
    } else if (action === 'changeCategory') {
      if (payload.category) {
        this.data.pages.forEach(p => {
          if (idSet.has(String(p.id))) {
            p.category = payload.category;
            p.lastModified = new Date().toISOString();
            updatedCount++;
          }
        });
      }
    } else if (action === 'setDraft') {
      this.data.pages.forEach(p => {
        if (idSet.has(String(p.id))) {
          p.status = 'draft';
          p.lastModified = new Date().toISOString();
          updatedCount++;
        }
      });
    } else if (action === 'setPublished') {
      this.data.pages.forEach(p => {
        if (idSet.has(String(p.id))) {
          p.status = 'published';
          p.lastModified = new Date().toISOString();
          updatedCount++;
        }
      });
    } else if (action === 'deletePermanent') {
      const beforeCount = this.data.pages.length;
      this.data.pages = this.data.pages.filter(p => !idSet.has(String(p.id)));
      updatedCount = beforeCount - this.data.pages.length;
    }

    if (updatedCount > 0) {
      this.save();
    }
    return updatedCount;
  }
}

// Icons the admin can pick for an award card (Font Awesome solid names, rendered as fa-solid fa-<name>)
Database.AWARD_ICONS = ['award', 'trophy', 'medal', 'star', 'certificate'];

module.exports = new Database();
