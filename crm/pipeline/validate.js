/*
 * Round 6: server-side validation of every lead with zod — length limits, types,
 * HTML stripped. The browser's checks are a convenience; these are the real ones.
 */
const { z } = require('zod');

/** Strip HTML tags and control characters; collapse whitespace. Stored text is plain text. */
function stripHtml(value) {
    return String(value == null ? '' : value)
        .replace(/<[^>]*>/g, ' ')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Indian mobile: 10 digits starting 6-9, optionally prefixed 0 / +91 / 91.
 * Returns E.164 (+91XXXXXXXXXX) or null.
 */
function toE164(raw) {
    let digits = String(raw || '').replace(/[^0-9]/g, '');
    if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    if (/^[6-9]\d{9}$/.test(digits)) return '+91' + digits;
    return null;
}

const clean = max => z.preprocess(v => stripHtml(v), z.string().max(max));
const phone = z.preprocess(v => toE164(v), z.string().regex(/^\+91[6-9]\d{9}$/, 'Please enter a valid 10-digit mobile number.').nullable()
    .refine(v => v !== null, 'Please enter a valid 10-digit mobile number.'));

const common = {
    name: clean(120).refine(v => v.length >= 1, 'Please enter the name.'),
    phone: phone,
    email: z.preprocess(v => stripHtml(v), z.union([z.literal(''), z.string().email().max(200)]).catch('')),
    department: clean(200),
    message: clean(2000),
    preferred_doctor: clean(150),
    form_location: clean(200),
    page_path: clean(300),
    idempotency_key: z.preprocess(v => String(v == null ? '' : v).trim(), z.string().min(8).max(100).regex(/^[A-Za-z0-9._:-]+$/, 'bad idempotency key'))
};

const appointmentSchema = z.object({
    ...common,
    appointment_date: z.preprocess(v => stripHtml(v), z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).catch('')),
    appointment_time: clean(50)
});

const enquirySchema = z.object(common);

/**
 * validateLead('appointment'|'callback'|'enquiry', fields)
 * -> { ok: true, data } | { ok: false, message }
 */
function validateLead(type, fields) {
    const schema = type === 'appointment' ? appointmentSchema : enquirySchema;
    const parsed = schema.safeParse(fields);
    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { ok: false, message: issue ? issue.message : 'Please check the form and try again.' };
    }
    return { ok: true, data: parsed.data };
}

module.exports = { validateLead, stripHtml, toE164 };
