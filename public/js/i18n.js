/**
 * Neotia Bhagirathi Hospital - Multilingual Translation System (i18n)
 * Supports: English (en), Hindi (hi)
 * Features:
 * - High-precision curated medical & healthcare terminology
 * - Seamless header language switcher (Desktop & Mobile)
 * - Deep DOM translation across headings, buttons, forms, placeholders & modals
 * - Automated Google Translate bridge for arbitrary long-form content
 * - Complete input & form protection (no values cleared or reset)
 * - Preservation of proper nouns (Doctor names, hospital brand, phones, addresses)
 * - Full persistence across sessions via cookies & localStorage
 */

(function () {
    'use strict';

    // 1. Supported Languages Configuration
    const SUPPORTED_LANGUAGES = {
        'en': { code: 'en', name: 'English', native: 'English', badge: 'EN', font: 'sans-serif' },
        'hi': { code: 'hi', name: 'Hindi', native: 'हिन्दी', badge: 'HI', font: "'Noto Sans Devanagari', 'Hind', sans-serif" }
    };

    // 2. Comprehensive Healthcare & Interface Dictionary
    const DICTIONARY = {
        // Client feedback round 1
        "Specialities": {
            hi: "विशेषज्ञताएं",
        },
        "About Us": {
            hi: "हमारे बारे में",
        },
        "Woman and Child Care Centre in Raipur": {
            hi: "रायपुर में महिला एवं शिशु देखभाल केंद्र",
        },
        "Woman & Child Care": {
            hi: "महिला एवं शिशु देखभाल",
        },
        "Your journey to motherhood and your child’s journey to a healthy future begin here.": {
            hi: "मातृत्व की ओर आपकी यात्रा और आपके बच्चे के स्वस्थ भविष्य की यात्रा यहीं से शुरू होती है।",
        },
        "Your journey to motherhood and your child’s journey to a healthy future begin here. At Neotia Bhagirathi Woman and Child Care Centre, Raipur, we offer care for women and children, with treatment planned around the needs of every mother and child.": {
            hi: "मातृत्व की ओर आपकी यात्रा और आपके बच्चे के स्वस्थ भविष्य की यात्रा यहीं से शुरू होती है। नियोटिया भागीरथी महिला एवं शिशु देखभाल केंद्र, रायपुर में हम महिलाओं और बच्चों की देखभाल करते हैं, और हर माँ और बच्चे की ज़रूरतों के अनुसार उपचार की योजना बनाते हैं।",
        },
        "From pregnancy and childbirth to your child’s growth and development, our doctors and care teams are here to listen, explain and support you at every stage.": {
            hi: "गर्भावस्था और प्रसव से लेकर आपके बच्चे के विकास तक, हमारे डॉक्टर और देखभाल टीमें हर चरण में आपकी बात सुनने, समझाने और आपका साथ देने के लिए यहाँ हैं।",
        },
        "Care at": {
            hi: "देखभाल:",
        },
        "Care for women and children": {
            hi: "महिलाओं और बच्चों की देखभाल",
        },
        "Obstetrics, gynaecology and maternity services": {
            hi: "प्रसूति, स्त्री रोग और मातृत्व सेवाएं",
        },
        "Paediatric and newborn care": {
            hi: "बाल एवं नवजात देखभाल",
        },
        "Specialist paediatric services": {
            hi: "बाल रोग विशेषज्ञ सेवाएं",
        },
        "Diagnostics and support services": {
            hi: "जांच एवं सहायक सेवाएं",
        },
        "Warm, patient-centred care": {
            hi: "स्नेहपूर्ण, रोगी-केंद्रित देखभाल",
        },
        "What’s New at Neotia Bhagirathi": {
            hi: "नियोटिया भागीरथी में नया क्या है",
        },
        "The latest updates and health articles from Neotia Bhagirathi": {
            hi: "नियोटिया भागीरथी से नवीनतम जानकारी और स्वास्थ्य लेख",
        },
        "Send us a message or request a callback and our team will get back to you.": {
            hi: "हमें संदेश भेजें या कॉलबैक का अनुरोध करें, हमारी टीम आपसे संपर्क करेगी।",
        },
        "Our team is happy to help.": {
            hi: "हमारी टीम आपकी मदद के लिए तत्पर है।",
        },
        "Emergency Line": {
            hi: "आपातकालीन लाइन",
        },
        "please seek urgent medical help at the nearest emergency department.": {
            hi: "कृपया निकटतम आपातकालीन विभाग में तुरंत चिकित्सा सहायता लें।",
        },
        "Your Care Experience": {
            hi: "आपकी देखभाल का अनुभव",
        },
        "Care planned around children, mothers and their families.": {
            hi: "बच्चों, माताओं और उनके परिवारों को ध्यान में रखकर बनाई गई देखभाल।",
        },
        "We understand that hospital visits can be daunting for children and stressful for parents. We plan each visit with this in mind.": {
            hi: "हम समझते हैं कि अस्पताल आना बच्चों के लिए डरावना और माता-पिता के लिए तनावपूर्ण हो सकता है। हम हर मुलाकात की योजना इसी बात को ध्यान में रखकर बनाते हैं।",
        },
        "Neotia Bhagirathi Woman and Child Care Centre, Raipur, is part of Neotia Healthcare, from Ambuja Neotia.": {
            hi: "नियोटिया भागीरथी महिला एवं शिशु देखभाल केंद्र, रायपुर, अंबुजा नियोटिया की नियोटिया हेल्थकेयर का हिस्सा है।",
        },
        "Our Vision": {
            hi: "हमारा दृष्टिकोण",
        },
        "Our desire is to work towards offering best-in-class healthcare facilities across geographies and segments.": {
            hi: "हमारी इच्छा है कि हम विभिन्न क्षेत्रों और वर्गों में सर्वोत्तम स्वास्थ्य सेवाएं उपलब्ध कराने की दिशा में काम करें।",
        },
        "Our Purpose": {
            hi: "हमारा उद्देश्य",
        },
        "We took birth to honour the Neotia family name and to serve the larger community by restoring Hope, Health and Happiness.": {
            hi: "हमारा जन्म नियोटिया परिवार के नाम का सम्मान करने और आशा, स्वास्थ्य एवं खुशी लौटाकर व्यापक समाज की सेवा करने के लिए हुआ।",
        },
        "Core Values": {
            hi: "मूल मूल्य",
        },
        "CARE": {
            hi: "देखभाल",
        },
        "Driven by warmth, thoughtfulness and attention to detail, making patients feel safe and looked after.": {
            hi: "स्नेह, संवेदनशीलता और बारीकियों पर ध्यान से प्रेरित, ताकि मरीज़ सुरक्षित महसूस करें और उनकी अच्छी देखभाल हो।",
        },
        "COMPETENCE": {
            hi: "दक्षता",
        },
        "Driven by responsible and capable actions, inspiring confidence and trust amongst our patients.": {
            hi: "ज़िम्मेदार और सक्षम कार्यों से प्रेरित, जो हमारे मरीज़ों में आत्मविश्वास और भरोसा जगाते हैं।",
        },
        "Our Promise": {
            hi: "हमारा वादा",
        },
        "Nurturing Hope, Health and Happiness.": {
            hi: "आशा, स्वास्थ्य और खुशी का पोषण।",
        },
        "Neotia Healthcare family": {
            hi: "नियोटिया हेल्थकेयर परिवार",
        },
        "Multispeciality Hospital": {
            hi: "मल्टीस्पेशियलिटी अस्पताल",
        },
        "Woman and Child Care Centre": {
            hi: "महिला एवं शिशु देखभाल केंद्र",
        },
        "OPD & Diagnostics Clinic": {
            hi: "ओपीडी एवं डायग्नोस्टिक्स क्लिनिक",
        },
        "Nursing Training Institute": {
            hi: "नर्सिंग प्रशिक्षण संस्थान",
        },
        "Support on your path to parenthood": {
            hi: "माता-पिता बनने की राह पर आपका साथ",
        },
        "We listen, explain each step in plain words and plan your care around you.": {
            hi: "हम आपकी बात सुनते हैं, हर चरण सरल शब्दों में समझाते हैं और आपकी देखभाल की योजना आपके अनुसार बनाते हैं।",
        },
        "Personalised care and clear guidance on your path to parenthood.": {
            hi: "माता-पिता बनने की राह पर व्यक्तिगत देखभाल और स्पष्ट मार्गदर्शन।",
        },
        "How we support you": {
            hi: "हम आपका साथ कैसे देते हैं",
        },
        "Fertility care can feel like a lot to take in. Our team explains your options and plans each step with you.": {
            hi: "प्रजनन देखभाल के बारे में एक साथ बहुत कुछ समझना पड़ सकता है। हमारी टीम आपके विकल्प समझाती है और आपके साथ मिलकर हर कदम की योजना बनाती है।",
        },
        "Your care team": {
            hi: "आपकी देखभाल टीम",
        },
        "Fertility specialists, reproductive endocrinologists, a genetic specialist, embryologists, nurses and counsellors.": {
            hi: "प्रजनन विशेषज्ञ, रिप्रोडक्टिव एंडोक्रिनोलॉजिस्ट, आनुवंशिक विशेषज्ञ, एम्ब्रियोलॉजिस्ट, नर्स और परामर्शदाता।",
        },
        "Personalised treatment plans": {
            hi: "व्यक्तिगत उपचार योजनाएं",
        },
        "Shaped around your medical history, lifestyle and emotional well-being.": {
            hi: "आपके चिकित्सा इतिहास, जीवनशैली और भावनात्मक स्वास्थ्य के अनुसार तैयार।",
        },
        "Diagnostic services": {
            hi: "जांच सेवाएं",
        },
        "Imaging and genetic testing to look for factors that may be affecting fertility.": {
            hi: "प्रजनन क्षमता को प्रभावित करने वाले कारणों का पता लगाने के लिए इमेजिंग और आनुवंशिक जांच।",
        },
        "Clear communication": {
            hi: "स्पष्ट संवाद",
        },
        "Treatment options and financial considerations explained at each step.": {
            hi: "हर चरण पर उपचार के विकल्प और खर्च से जुड़ी बातें समझाई जाती हैं।",
        },
        "Counselling support": {
            hi: "परामर्श सहायता",
        },
        "Psychological counselling for the emotional side of fertility care.": {
            hi: "प्रजनन देखभाल के भावनात्मक पक्ष के लिए मनोवैज्ञानिक परामर्श।",
        },
        "To get started, book an appointment or request a callback.": {
            hi: "शुरू करने के लिए अपॉइंटमेंट बुक करें या कॉलबैक का अनुरोध करें।",
        },
        "Testimonials": {
            hi: "प्रशंसापत्र",
        },
        "Placeholder": {
            hi: "नमूना",
        },
        "Patient name": {
            hi: "मरीज़ का नाम",
        },
        "Patient testimonial — to be provided by the Neotia Bhagirathi team.": {
            hi: "मरीज़ का प्रशंसापत्र — नियोटिया भागीरथी टीम द्वारा उपलब्ध कराया जाएगा।",
        },
        "For a medical emergency, seek urgent medical help straight away. For non-urgent concerns about your child, you can book an appointment with a paediatrician through our Book An Appointment page.": {
            hi: "चिकित्सा आपात स्थिति में तुरंत चिकित्सा सहायता लें। बच्चे से जुड़ी गैर-आपातकालीन चिंताओं के लिए आप हमारे अपॉइंटमेंट बुक करें पेज से बाल रोग विशेषज्ञ के साथ अपॉइंटमेंट बुक कर सकते हैं।",
        },
        "You can book online through our Book An Appointment page, or choose Request a Callback and our team will call you.": {
            hi: "आप हमारे अपॉइंटमेंट बुक करें पेज से ऑनलाइन बुक कर सकते हैं, या कॉलबैक का अनुरोध करें चुनें और हमारी टीम आपको कॉल करेगी।",
        },
        // Navigation & Top Bar
        'Call Emergency': {
            hi: 'आपातकालीन कॉल',
        },
        'Emergency': {
            hi: 'आपातकालीन',
        },
        'Appointment': {
            hi: 'अपॉइंटमेंट',
        },
        'Book Appointment': {
            hi: 'अपॉइंटमेंट बुक करें',
        },
        'Book An Appointment': {
            hi: 'अपॉइंटमेंट बुक करें',
        },
        // Raipur speciality list (sitemap order) and its group tabs
        'Obstetrics & Gynaecology': {
            hi: 'प्रसूति एवं स्त्री रोग',
        },
        'Maternity & Birthing': {
            hi: 'मातृत्व एवं प्रसव',
        },
        'Foetal Medicine': {
            hi: 'भ्रूण चिकित्सा',
        },
        "Women's Health & Gynae-Onco Screening": {
            hi: 'महिला स्वास्थ्य एवं स्त्री-रोग कैंसर जांच',
        },
        'Lactation Support': {
            hi: 'स्तनपान सहायता',
        },
        'Fertility & IVF': {
            hi: 'प्रजनन एवं आईवीएफ',
        },
        'Paediatrics': {
            hi: 'बाल रोग',
        },
        'Neonatology & NICU': {
            hi: 'नवजात शिशु रोग एवं एनआईसीयू',
        },
        'Paediatric Intensive Care (PICU)': {
            hi: 'बाल गहन चिकित्सा (पीआईसीयू)',
        },
        'Vaccination & Immunisation': {
            hi: 'टीकाकरण एवं प्रतिरक्षण',
        },
        'Diagnostics (USG / CT-MRI / Lab)': {
            hi: 'जांच सेवाएं (यूएसजी / सीटी-एमआरआई / लैब)',
        },
        'Child Care': {
            hi: 'शिशु देखभाल',
        },
        'Support': {
            hi: 'सहायक सेवाएं',
        },
        'Details for this speciality will be added soon.': {
            hi: 'इस विशेषज्ञता का विवरण जल्द ही जोड़ा जाएगा।',
        },
        'Find a Doctor': {
            hi: 'डॉक्टर खोजें',
        },
        'Find a Doctor & Medical Faculty Directory': {
            hi: 'डॉक्टर एवं विशेषज्ञ फैकल्टी डायरेक्टरी',
        },
        'Experience': {
            hi: 'अस्पताल अनुभव',
        },
        'Blog': {
            hi: 'स्वास्थ्य लेख एवं ब्लॉग',
        },
        'Contact': {
            hi: 'संपर्क करें',
        },
        'Contact Us': {
            hi: 'हमसे संपर्क करें',
        },
        'Request a Callback': {
            hi: 'कॉलबैक का अनुरोध करें',
        },
        'Request A Callback': {
            hi: 'कॉलबैक का अनुरोध करें',
        },
        'Request Callback Now': {
            hi: 'अभी कॉलबैक का अनुरोध करें',
        },
        'Search For Doctor & Specialties...': {
            hi: 'डॉक्टर या विशेषज्ञता खोजें...',
        },
        'Search': {
            hi: 'खोजें',
        },
        'Specialties': {
            hi: 'विशेषज्ञताएं',
        },

        // Clinical Departments & Super-Specialities
        'Paediatric Cardiac Science': {
            hi: 'पीडियाट्रिक कार्डिएक साइंस (बाल हृदय रोग)',
        },
        'Paediatric Gastroenterology': {
            hi: 'पीडियाट्रिक गैस्ट्रोएंटरोलॉजी (बाल पेट रोग)',
        },
        'Paediatric Neurology': {
            hi: 'पीडियाट्रिक न्यूरोलॉजी (बाल स्नायु रोग)',
        },
        'Paediatric Surgery': {
            hi: 'पीडियाट्रिक सर्जरी (बाल शल्य चिकित्सा)',
        },
        'Paediatric Orthopaedics': {
            hi: 'पीडियाट्रिक ऑर्थोपेडिक्स (बाल हड्डी रोग)',
        },
        'Paediatric Nephrology': {
            hi: 'पीडियाट्रिक नेफ्रोलॉजी (बाल किडनी रोग)',
        },
        'Paediatric Urology': {
            hi: 'पीडियाट्रिक यूरोलॉजी (बाल मूत्र रोग)',
        },
        'Paediatric Endocrinology': {
            hi: 'पीडियाट्रिक एंडोक्रिनोलॉजी (बाल हार्मोन एवं वृद्धि)',
        },
        'Paediatric Medicine': {
            hi: 'पीडियाट्रिक मेडिसिन (बाल सामान्य चिकित्सा)',
        },
        'CT / MRI Scan': {
            hi: 'सीटी एवं एमआरआई स्कैन (उन्नत रेडियोलॉजी)',
        },
        'Neonatal Intensive Care': {
            hi: 'नियोनेटल इंटेंसिव केयर (लेवल 3 एनआईसीयू)',
        },
        'Vaccination and Preventive Care': {
            hi: 'टीकाकरण एवं निवारक स्वास्थ्य सेवा',
        },
        'Paediatric ENT': {
            hi: 'पीडियाट्रिक ईएनटी (बाल कान, नाक, गला)',
        },
        'Paediatric Dentistry': {
            hi: 'पीडियाट्रिक डेंटिस्ट्री (बाल दंत चिकित्सा)',
        },
        'Foetal Medicine and Maternal Care': {
            hi: 'भ्रूण चिकित्सा एवं उच्च जोखिम मातृ देखभाल',
        },
        'Obstetrics and Gynaecology': {
            hi: 'प्रसूति एवं स्त्री रोग विभाग',
        },
        'Fertility and Reproductive Medicine': {
            hi: 'फर्टिलिटी एवं प्रजनन चिकित्सा (आईवीएफ केंद्र)',
        },
        'Cardiac Cath Lab': {
            hi: 'कार्डिएक कैथ लैब (कैथेटराइजेशन प्रयोगशाला)',
        },

        // Homepage & Section Headings
        'Paediatric Care': {
            hi: 'बाल चिकित्सा देखभाल',
        },
        'Woman Care': {
            hi: 'महिला स्वास्थ्य देखभाल',
        },
        'Why Choose Us': {
            hi: 'हमें क्यों चुनें',
        },
        'Key Highlights': {
            hi: 'प्रमुख विशेषताएं',
        },
        'Meet Our Specialists': {
            hi: 'हमारे विशेषज्ञ डॉक्टरों से मिलें',
        },
        'Latest Health Articles': {
            hi: 'नवीनतम स्वास्थ्य एवं चिकित्सा लेख',
        },
        'Frequently Asked Questions': {
            hi: 'अक्सर पूछे जाने वाले प्रश्न (FAQ)',
        },
        'Patient Stories': {
            hi: 'रोगियों के अनुभव एवं कहानियां',
        },

        // Forms & Modals
        'Your Name *': {
            hi: 'आपका पूरा नाम *',
        },
        'Your Name': {
            hi: 'आपका नाम',
        },
        'Patient Full Name': {
            hi: 'रोगी का पूरा नाम',
        },
        'Patient Full Name *': {
            hi: 'रोगी का पूरा नाम *',
        },
        'Phone Number *': {
            hi: 'मोबाइल नंबर *',
        },
        'Phone Number': {
            hi: 'मोबाइल नंबर',
        },
        'Mobile Number': {
            hi: 'मोबाइल नंबर',
        },
        'Mobile Number *': {
            hi: 'मोबाइल नंबर *',
        },
        'Email Address': {
            hi: 'ईमेल पता',
        },
        'Email Address (Optional)': {
            hi: 'ईमेल पता (वैकल्पिक)',
        },
        'Department / Query': {
            hi: 'विभाग / प्रश्न का प्रकार',
        },
        'Department': {
            hi: 'चिकित्सा विभाग',
        },
        'Select Speciality': {
            hi: 'विशेषज्ञता चुनें',
        },
        'Select Doctor': {
            hi: 'डॉक्टर चुनें',
        },
        'Selected Doctor': {
            hi: 'चयनित डॉक्टर',
        },
        'Preferred Date': {
            hi: 'पसंदीदा परामर्श तिथि',
        },
        'Preferred Date *': {
            hi: 'पसंदीदा परामर्श तिथि *',
        },
        'Message / Query': {
            hi: 'आपका संदेश / चिकित्सा विवरण',
        },
        'Your Message': {
            hi: 'आपका संदेश',
        },
        'Patient Info': {
            hi: 'रोगी की जानकारी',
        },
        'Date & Details': {
            hi: 'तारीख एवं विवरण',
        },
        'Next: Choose Date': {
            hi: 'आगे: तारीख चुनें',
        },
        'Confirm Booking': {
            hi: 'बुकिंग कन्फर्म करें',
        },
        'Back': {
            hi: 'वापस जाएं',
        },
        // Speciality page booking form (views/partials/speciality-booking.ejs)
        'Book Your Appointment': {
            hi: 'अपना अपॉइंटमेंट बुक करें',
        },
        'Your details': {
            hi: 'आपकी जानकारी',
        },
        'Appointment details': {
            hi: 'अपॉइंटमेंट की जानकारी',
        },
        'Patient Name': {
            hi: 'रोगी का नाम',
        },
        'Mobile': {
            hi: 'मोबाइल',
        },
        'Email Id': {
            hi: 'ईमेल आईडी',
        },
        'Speciality': {
            hi: 'विशेषज्ञता',
        },
        'Doctor': {
            hi: 'डॉक्टर',
        },
        'Any Doctor': {
            hi: 'कोई भी डॉक्टर',
        },
        'Preferred date': {
            hi: 'पसंदीदा तारीख',
        },
        'Next →': {
            hi: 'आगे →',
        },
        '← Back': {
            hi: '← वापस जाएं',
        },
        'Submit Request': {
            hi: 'अनुरोध भेजें',
        },
        'Please wait..': {
            hi: 'कृपया प्रतीक्षा करें..',
        },
        'Submitting...': {
            hi: 'जमा हो रहा है...',
        },
        'Thank You!': {
            hi: 'धन्यवाद!',
        },
        'Enter your full name': {
            hi: 'अपना पूरा नाम दर्ज करें',
        },
        'Enter 10-digit mobile number': {
            hi: '10 अंकों का मोबाइल नंबर दर्ज करें',
        },
        '10-digit mobile number': {
            hi: '10 अंकों का मोबाइल नंबर',
        },
        'Enter patient full name': {
            hi: 'रोगी का पूरा नाम दर्ज करें',
        },
        'How can we help you? Describe your query or medical concern': {
            hi: 'हम आपकी कैसे मदद कर सकते हैं? अपना प्रश्न या चिकित्सा संबंधी चिंता लिखें',
        },
        'Send Message': {
            hi: 'संदेश भेजें',
        },

        // Footer & Utility
        'Centers of Clinical Excellence': {
            hi: 'उन्नत क्लिनिकल उत्कृष्टता केंद्र',
        },
        'Quick Links': {
            hi: 'त्वरित लिंक',
        },
        'Patients & Visitors': {
            hi: 'रोगी एवं आगंतुक',
        },
        'Emergency Contact': {
            hi: 'आपातकालीन हेल्पलाइन नंबर',
        },
        'OPD Enquiries': {
            hi: 'ओपीडी पूछताछ एवं परामर्श',
        },
        'All Rights Reserved': {
            hi: 'सर्वाधिकार सुरक्षित',
        },
        'Privacy Policy': {
            hi: 'गोपनीयता नीति',
        },
        'Disclaimer': {
            hi: 'चिकित्सा अस्वीकरण एवं कानूनी सूचना',
        },
        'View Profile': {
            hi: 'प्रोफाइल देखें',
        },
        'Book Consultation': {
            hi: 'परामर्श बुक करें',
        },
        'Experience & Qualifications': {
            hi: 'अनुभव एवं योग्यताएं',
        },
        'Special Interests & Expertise': {
            hi: 'विशेषज्ञता एवं रुचि के क्षेत्र',
        },
        // Round 4: four speciality pages, doctor hero, cards
        "Paediatric": { hi: "बाल रोग" },
        "Gynaecology": { hi: "स्त्री रोग" },
        "Maternity and Obstetrics": { hi: "मातृत्व एवं प्रसूति" },
        "IVF and Reproductive Medicine": { hi: "आईवीएफ एवं प्रजनन चिकित्सा" },
        "OPD timings": { hi: "ओपीडी समय" },
        "Days": { hi: "दिन" },
        "Timings": { hi: "समय" },
        "OPD type": { hi: "ओपीडी प्रकार" },
        "Book": { hi: "बुक करें" },
        "Doctor timings and days may vary as per hospital policy.": { hi: "डॉक्टर का समय और दिन अस्पताल की नीति के अनुसार बदल सकते हैं।" },
        "View Profile": { hi: "प्रोफ़ाइल देखें" },
        "Quick Booking": { hi: "त्वरित बुकिंग" },
        "Why Choose": { hi: "क्यों चुनें" },
        "Frequently Asked Questions": { hi: "अक्सर पूछे जाने वाले प्रश्न" },
        // Round 5: speciality pages from the client's Raipur draft (the content is the client's Hindi; these are the UI bits)
        "To be confirmed": { hi: "पुष्टि होना बाकी" },
        "Photo slot": { hi: "फ़ोटो के लिए जगह" },
        "Legal note": { hi: "कानूनी सूचना" },
        "Paediatrics & Neonatology": { hi: "शिशु एवं नवजात रोग विभाग" },
        "Maternity & Obstetrics": { hi: "प्रसूति एवं गर्भावस्था देखभाल" },
        "IVF & Reproductive Medicine": { hi: "IVF एवं प्रजनन चिकित्सा" },
        // Site search (autocomplete + /search page)
        "Did you mean": { hi: "क्या आपका मतलब था" },
        "Doctors in": { hi: "इस विभाग के डॉक्टर:" },
        "Show all": { hi: "सभी दिखाएं" },
        "Showing results for": { hi: "इसके लिए परिणाम दिखाए जा रहे हैं:" },
        "Search instead for": { hi: "इसके बजाय खोजें:" },
        "See all results for": { hi: "सभी परिणाम देखें:" },
        "No matches for": { hi: "कोई मेल नहीं मिला:" },
        "Try a speciality, a doctor’s name or a word like pregnancy, vaccine or scan.": { hi: "कोई विशेषज्ञता, डॉक्टर का नाम या गर्भावस्था, टीका या स्कैन जैसा शब्द आज़माएं।" },
        "Specialities": { hi: "विशेषज्ञताएं" },
        "Doctors": { hi: "डॉक्टर" },
        "Events": { hi: "कार्यक्रम" },
        "Pages": { hi: "पेज" },
        "Search results": { hi: "खोज परिणाम" },
        "Search suggestions": { hi: "खोज सुझाव" },
        "results": { hi: "परिणाम" },
        "result": { hi: "परिणाम" },
        "for": { hi: "के लिए" },
        "or": { hi: "या" },
        "matches": { hi: "मेल खाता है" },
        "as the closest match for": { hi: "निकटतम मेल के रूप में:" },
        "Showing": { hi: "दिखाया जा रहा है" },
        "No results found": { hi: "कोई परिणाम नहीं मिला" },
        "Browse all specialities": { hi: "सभी विशेषज्ञताएं देखें" },
        "Try a doctor’s name, a speciality or a common word such as pregnancy, vaccine or scan.": { hi: "डॉक्टर का नाम, विशेषज्ञता या गर्भावस्था, टीका या स्कैन जैसा सामान्य शब्द आज़माएं।" },
        "Search for a doctor or speciality": { hi: "डॉक्टर या विशेषज्ञता खोजें" },
        // Round 3 (doctor profile, Rainbow Bridge / events slider)
        "Quick Appointment": {
            hi: "त्वरित अपॉइंटमेंट",
        },
        "Doctor Overview": {
            hi: "डॉक्टर का परिचय",
        },
        "Other Specialists in this Department": {
            hi: "इस विभाग के अन्य विशेषज्ञ",
        },
        "Registration": {
            hi: "पंजीकरण",
        },
        "OPD Direct Line": {
            hi: "ओपीडी सीधी लाइन",
        },
        "Education": {
            hi: "शिक्षा",
        },
        "Key Skills & Expertise": {
            hi: "प्रमुख कौशल और विशेषज्ञता",
        },
        "Procedural Skills": {
            hi: "प्रक्रियात्मक कौशल",
        },
        "Memberships": {
            hi: "सदस्यताएं",
        },
        "Professional Philosophy": {
            hi: "पेशेवर दृष्टिकोण",
        },
        "Skills & Certifications": {
            hi: "कौशल और प्रमाणपत्र",
        },
        "Areas of Clinical Expertise": {
            hi: "नैदानिक विशेषज्ञता के क्षेत्र",
        },
        "Rainbow Bridge": {
            hi: "रेनबो ब्रिज",
        },
        "Social Welfare Initiative": {
            hi: "सामाजिक कल्याण पहल",
        },
        "Upcoming event – details to be provided": {
            hi: "आगामी कार्यक्रम – विवरण दिया जाना है",
        },
        "Upcoming event": {
            hi: "आगामी कार्यक्रम",
        },
        "Current event": {
            hi: "वर्तमान कार्यक्रम",
        },
        // Round 3 (homepage care slider, restored speciality content layout)
        "Care for Mothers, at Every Stage": {
            hi: "माताओं की देखभाल, हर चरण में",
        },
        "Support through pregnancy, childbirth and beyond.": {
            hi: "गर्भावस्था, प्रसव और उसके बाद भी सहयोग।",
        },
        "Explore Woman Care": {
            hi: "महिला देखभाल देखें",
        },
        "Caring for Your Child’s Health": {
            hi: "आपके बच्चे के स्वास्थ्य की देखभाल",
        },
        "Care for newborns, children and teenagers.": {
            hi: "नवजातों, बच्चों और किशोरों की देखभाल।",
        },
        "Explore Child Care": {
            hi: "शिशु देखभाल देखें",
        },
        "Mother Care": {
            hi: "मातृ देखभाल",
        },
        "Advice / Case Studies": {
            hi: "सलाह / केस स्टडी",
        },
        "Case Studies": {
            hi: "केस स्टडी",
        },
        "We have dedicated clinic for": {
            hi: "हमारे पास इनके लिए समर्पित क्लिनिक हैं",
        },
        "Our Specialised Services include:": {
            hi: "हमारी विशेष सेवाओं में शामिल हैं:",
        },
        "Our Specialised Services Include:": {
            hi: "हमारी विशेष सेवाओं में शामिल हैं:",
        },
        "Show section": {
            hi: "अनुभाग दिखाएं",
        },
        // Round 2 (speciality template, booking form, doctor profile, homepage slider, events, search)
        "Care for women at every stage of life: pregnancy and birth, routine check-ups and screening, fertility and the changes of midlife. Our gynaecologists and obstetricians listen first and plan care around you.": {
            hi: "जीवन के हर चरण में महिलाओं की देखभाल: गर्भावस्था और प्रसव, नियमित जांच और स्क्रीनिंग, प्रजनन और मध्य आयु के बदलाव। हमारे स्त्री रोग और प्रसूति विशेषज्ञ पहले आपकी बात सुनते हैं और आपके अनुसार देखभाल की योजना बनाते हैं।",
        },
        "Care for children from birth to adolescence, from everyday illnesses to newborn and intensive care. Our paediatricians and paediatric specialists take time to listen to you and your child.": {
            hi: "जन्म से किशोरावस्था तक बच्चों की देखभाल, रोज़मर्रा की बीमारियों से लेकर नवजात और गहन देखभाल तक। हमारे बाल रोग विशेषज्ञ आपकी और आपके बच्चे की बात सुनने के लिए समय निकालते हैं।",
        },
        "Infection control protocols for the NICU, operating theatres and wards, with regular cleaning and air handling.": {
            hi: "NICU, ऑपरेशन थिएटर और वार्डों के लिए संक्रमण नियंत्रण प्रोटोकॉल, नियमित सफाई और वायु प्रबंधन के साथ।",
        },
        "Choose the speciality, find the doctor, book an appointment.": {
            hi: "विशेषज्ञता चुनें, डॉक्टर खोजें, अपॉइंटमेंट बुक करें।",
        },
        "Booking with": {
            hi: "बुकिंग:",
        },
        "You can change the doctor in step 2.": {
            hi: "आप चरण 2 में डॉक्टर बदल सकते हैं।",
        },
        "Speciality pre-selected:": {
            hi: "विशेषज्ञता पहले से चुनी गई:",
        },
        "You can change it in step 2.": {
            hi: "आप इसे चरण 2 में बदल सकते हैं।",
        },
        "Health camps, awareness classes and community outreach from Neotia Bhagirathi, Raipur.": {
            hi: "नियोटिया भागीरथी, रायपुर की ओर से स्वास्थ्य शिविर, जागरूकता कक्षाएं और सामुदायिक आउटरीच।",
        },
        "Explore Rainbow Bridge": {
            hi: "रेनबो ब्रिज के बारे में जानें",
        },
        "Overview": {
            hi: "परिचय",
        },
        "What we care for": {
            hi: "हम किन बातों की देखभाल करते हैं",
        },
        "Your care journey": {
            hi: "आपकी देखभाल की यात्रा",
        },
        "Our doctors": {
            hi: "हमारे डॉक्टर",
        },
        "Experience our facility": {
            hi: "हमारी सुविधा देखें",
        },
        "Ready to book?": {
            hi: "बुक करने के लिए तैयार?",
        },
        "Choose a date online, or ask us to call you back.": {
            hi: "ऑनलाइन तारीख चुनें, या हमें कॉलबैक के लिए कहें।",
        },
        "Quick Booking": {
            hi: "त्वरित बुकिंग",
        },
        "Book an appointment": {
            hi: "अपॉइंटमेंट बुक करें",
        },
        "Placeholder – content to be provided": {
            hi: "प्लेसहोल्डर – सामग्री दी जानी है",
        },
        "Facility photos and video will appear here once the hospital shares them.": {
            hi: "अस्पताल द्वारा साझा किए जाने पर यहां सुविधा की तस्वीरें और वीडियो दिखाई देंगे।",
        },
        "View all doctors": {
            hi: "सभी डॉक्टर देखें",
        },
        "Home": {
            hi: "होम",
        },
        "Events & Outreach": {
            hi: "कार्यक्रम और आउटरीच",
        },
        "Find care by speciality": {
            hi: "विशेषज्ञता के अनुसार देखभाल खोजें",
        },
        "Availability": {
            hi: "उपलब्धता",
        },
        "Doctor timings and days may vary as per hospital policy.": {
            hi: "अस्पताल की नीति के अनुसार डॉक्टर के समय और दिन बदल सकते हैं।",
        },
        "Languages": {
            hi: "भाषाएं",
        },
        "Qualifications": {
            hi: "योग्यताएं",
        },
        "Clinical expertise": {
            hi: "नैदानिक विशेषज्ञता",
        },
        "Education and experience": {
            hi: "शिक्षा और अनुभव",
        },
        "Education": {
            hi: "शिक्षा",
        },
        "Awards & Accolades": {
            hi: "पुरस्कार और सम्मान",
        },
        "Awards and accolades will appear here once the hospital shares them.": {
            hi: "अस्पताल द्वारा साझा किए जाने पर यहां पुरस्कार और सम्मान दिखाई देंगे।",
        },
        "About the doctor": {
            hi: "डॉक्टर के बारे में",
        },
        "Other doctors in this speciality": {
            hi: "इस विशेषज्ञता के अन्य डॉक्टर",
        },
        "Awards": {
            hi: "पुरस्कार",
        },
        "Upcoming events": {
            hi: "आगामी कार्यक्रम",
        },
        "Past events": {
            hi: "पिछले कार्यक्रम",
        },
        "There are no events announced at the moment. Please check back soon.": {
            hi: "फिलहाल कोई कार्यक्रम घोषित नहीं है। कृपया जल्द ही दोबारा देखें।",
        },
        "Learn more": {
            hi: "और जानें",
        },
        "Details to be confirmed": {
            hi: "विवरण की पुष्टि की जानी है",
        },
        "Search results": {
            hi: "खोज परिणाम",
        },
        "Search for a doctor or speciality": {
            hi: "डॉक्टर या विशेषज्ञता खोजें",
        },
        "Did you mean": {
            hi: "क्या आपका मतलब था",
        },
        "No results found.": {
            hi: "कोई परिणाम नहीं मिला।",
        },
        "Try a doctor’s name, a speciality or a common word such as pregnancy, vaccine or scan.": {
            hi: "किसी डॉक्टर का नाम, विशेषज्ञता या गर्भावस्था, टीका या स्कैन जैसा सामान्य शब्द आज़माएं।",
        },
        "Browse all specialities": {
            hi: "सभी विशेषज्ञताएं देखें",
        },
        "Doctors": {
            hi: "डॉक्टर",
        },
        "Previous slide": {
            hi: "पिछली स्लाइड",
        },
        "Next slide": {
            hi: "अगली स्लाइड",
        },
        "Pause": {
            hi: "रोकें",
        },
        "Play": {
            hi: "चलाएं",
        },
        "Hero image – woman receiving care – to be supplied by the hospital": {
            hi: "हीरो छवि – देखभाल प्राप्त करती महिला – अस्पताल द्वारा दी जानी है",
        },
        "PCOS awareness class – details to be confirmed": {
            hi: "PCOS जागरूकता कक्षा – विवरण की पुष्टि की जानी है",
        },
        "Children’s Day vaccination drive – details to be confirmed": {
            hi: "बाल दिवस टीकाकरण अभियान – विवरण की पुष्टि की जानी है",
        },
        "Campaign": {
            hi: "अभियान",
        },
        "Award title – to be provided": {
            hi: "पुरस्कार का नाम – दिया जाना है",
        },
        "Book an Appointment": {
            hi: "अपॉइंटमेंट बुक करें",
        },
        "Choose the speciality, pick a doctor and a date. Our team will call to confirm.": {
            hi: "विशेषज्ञता चुनें, डॉक्टर और तारीख चुनें। हमारी टीम पुष्टि के लिए कॉल करेगी।",
        },
    };

    // 3. State & Persistence Management
    // Extra strings for this page (speciality FAQs: public/js/i18n-faqs.js)
    Object.assign(DICTIONARY, window.NEOTIA_I18N_EXTRA || {});

    function getStoredLang() {
        // 1. Check URL param ?lang=XX
        const urlParams = new URLSearchParams(window.location.search);
        const urlLang = urlParams.get('lang');
        if (urlLang && SUPPORTED_LANGUAGES[urlLang]) {
            setStoredLang(urlLang);
            return urlLang;
        }

        // 2. Check localStorage
        try {
            const local = localStorage.getItem('neotia_lang');
            if (local && SUPPORTED_LANGUAGES[local]) return local;
        } catch (e) {}

        // 3. Check cookies (neotia_lang or googtrans)
        const match = document.cookie.match(/(?:^|; )neotia_lang=([a-z]{2})/);
        if (match && SUPPORTED_LANGUAGES[match[1]]) return match[1];

        const gtMatch = document.cookie.match(/(?:^|; )googtrans=\/en\/([a-z]{2})/);
        if (gtMatch && SUPPORTED_LANGUAGES[gtMatch[1]]) return gtMatch[1];

        return 'en';
    }

    function setStoredLang(lang) {
        if (!SUPPORTED_LANGUAGES[lang]) return;
        try {
            localStorage.setItem('neotia_lang', lang);
        } catch (e) {}

        // Set neotia_lang cookie (1 year)
        const date = new Date();
        date.setTime(date.getTime() + (365 * 24 * 60 * 60 * 1000));
        const expires = '; expires=' + date.toUTCString();
        document.cookie = 'neotia_lang=' + lang + expires + '; path=/; SameSite=Lax';

        // Set Google Translate cookie so automated bridge syncs seamlessly
        document.cookie = 'googtrans=/en/' + lang + expires + '; path=/; SameSite=Lax';
        const hostname = window.location.hostname;
        if (hostname && hostname !== 'localhost') {
            document.cookie = 'googtrans=/en/' + lang + expires + '; path=/; domain=.' + hostname + '; SameSite=Lax';
        }
    }

    // Visitors who chose a language we no longer offer (e.g. Bengali, Odia) are reset to English.
    // Runs before the Google Translate script loads, because the widget reads the googtrans cookie on its own.
    function resetUnsupportedLang() {
        let stale = false;
        try {
            const local = localStorage.getItem('neotia_lang');
            if (local && !SUPPORTED_LANGUAGES[local]) stale = true;
        } catch (e) {}
        const urlLang = new URLSearchParams(window.location.search).get('lang');
        if (urlLang && !SUPPORTED_LANGUAGES[urlLang]) stale = true;
        const match = document.cookie.match(/(?:^|; )neotia_lang=([a-z]{2})/);
        if (match && !SUPPORTED_LANGUAGES[match[1]]) stale = true;
        const gtMatch = document.cookie.match(/(?:^|; )googtrans=\/en\/([a-z]{2})/);
        if (gtMatch && !SUPPORTED_LANGUAGES[gtMatch[1]]) stale = true;
        if (stale) setStoredLang('en');
    }

    // Noto Sans Devanagari is the Hindi fallback in --font-brand; only download it once Hindi is chosen
    function ensureHindiFont() {
        if (document.getElementById('font-hindi')) return;
        const link = document.createElement('link');
        link.id = 'font-hindi';
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;700&display=swap';
        document.head.appendChild(link);
    }

    // 4. Proper Noun Protection
    // Adds class="notranslate" and translate="no" to doctors, contacts, addresses, logos
    function protectProperNouns() {
        const doctorSelectors = [
            '.doctor-card h4', '.doctor-card h3', '.doctor-name', '.doc-title',
            '[data-name]', '.doctor-card-col h4', '#pop_consultant',
            '.specialist-name', '.doctor-detail-header h1', '.author-name'
        ];
        doctorSelectors.forEach(sel => {
            document.querySelectorAll(sel).forEach(el => {
                el.classList.add('notranslate');
                el.setAttribute('translate', 'no');
            });
        });

        const brandSelectors = [
            '.navbar-brand', '.footer-logo', '.logo-part img', '.call-box-area a[href^="tel:"]',
            'a[href^="mailto:"]', '.emergency-number', '.notranslate-custom'
        ];
        brandSelectors.forEach(sel => {
            document.querySelectorAll(sel).forEach(el => {
                el.classList.add('notranslate');
                el.setAttribute('translate', 'no');
            });
        });
    }

    // 5. High-Precision DOM Dictionary Translator
    // Fast, flicker-free, 100% human-quality medical terms
    function applyDictionaryTranslations(targetLang) {
        if (!targetLang || targetLang === 'en') {
            // Restore English original text from data-i18n-orig if present
            document.querySelectorAll('[data-i18n-orig]').forEach(el => {
                el.textContent = el.getAttribute('data-i18n-orig');
            });
            document.querySelectorAll('[data-i18n-orig-placeholder]').forEach(el => {
                el.setAttribute('placeholder', el.getAttribute('data-i18n-orig-placeholder'));
            });
            return;
        }

        // Translate text nodes using dictionary keys
        const walker = document.createTreeWalker(
            document.body,
            NodeFilter.SHOW_TEXT,
            {
                acceptNode: function (node) {
                    // Ignore scripts, styles, notranslate elements, code, inputs
                    const parent = node.parentElement;
                    if (!parent) return NodeFilter.FILTER_REJECT;
                    if (parent.closest('.notranslate, script, style, code, pre, noscript')) {
                        return NodeFilter.FILTER_REJECT;
                    }
                    if (node.nodeValue.trim().length > 0) {
                        return NodeFilter.FILTER_ACCEPT;
                    }
                    return NodeFilter.FILTER_REJECT;
                }
            }
        );

        const nodesToTranslate = [];
        while (walker.nextNode()) {
            nodesToTranslate.push(walker.currentNode);
        }

        nodesToTranslate.forEach(node => {
            const raw = node.nodeValue.trim();
            if (DICTIONARY[raw] && DICTIONARY[raw][targetLang]) {
                const parent = node.parentElement;
                if (parent && !parent.hasAttribute('data-i18n-orig')) {
                    parent.setAttribute('data-i18n-orig', raw);
                }
                node.nodeValue = node.nodeValue.replace(raw, DICTIONARY[raw][targetLang]);
            }
        });

        // Translate Placeholders on inputs & textareas
        document.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(input => {
            const orig = input.getAttribute('data-i18n-orig-placeholder') || input.getAttribute('placeholder');
            const clean = orig ? orig.trim() : '';
            if (DICTIONARY[clean] && DICTIONARY[clean][targetLang]) {
                if (!input.hasAttribute('data-i18n-orig-placeholder')) {
                    input.setAttribute('data-i18n-orig-placeholder', orig);
                }
                input.setAttribute('placeholder', DICTIONARY[clean][targetLang]);
            }
        });

        // Translate Button Values & aria-labels
        document.querySelectorAll('input[type="submit"], input[type="button"], button').forEach(btn => {
            const txt = btn.textContent.trim();
            if (DICTIONARY[txt] && DICTIONARY[txt][targetLang]) {
                if (!btn.hasAttribute('data-i18n-orig')) {
                    btn.setAttribute('data-i18n-orig', txt);
                }
                // Only replace text content if no icon or keep icons
                const icon = btn.querySelector('i, svg');
                if (icon) {
                    btn.childNodes.forEach(child => {
                        if (child.nodeType === Node.TEXT_NODE && child.nodeValue.trim() === txt) {
                            child.nodeValue = ' ' + DICTIONARY[txt][targetLang] + ' ';
                        }
                    });
                } else {
                    btn.textContent = DICTIONARY[txt][targetLang];
                }
            }
        });
    }

    // 6. Automated Google Translate Bridge
    // Translates full articles, detailed medical descriptions, FAQs and CMS bodies
    let googleTranslateInitialized = false;

    window.googleTranslateElementInit = function () {
        if (googleTranslateInitialized) return;
        try {
            new window.google.translate.TranslateElement({
                pageLanguage: 'en',
                includedLanguages: 'en,hi',
                autoDisplay: false,
                multilanguagePage: true
            }, 'google_translate_element');
            googleTranslateInitialized = true;
        } catch (e) {
            console.warn('[i18n] Google Translate initialization error:', e);
        }
    };

    function loadGoogleTranslateScript() {
        if (window.google && window.google.translate) return;
        const existingScript = document.getElementById('google-translate-script');
        if (existingScript) return;

        const script = document.createElement('script');
        script.id = 'google-translate-script';
        script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
        script.async = true;
        script.onerror = function () {
            console.info('[i18n] Running in standalone dictionary translation mode.');
        };
        document.head.appendChild(script);
    }

    function triggerGoogleTranslateChange(targetLang) {
        // The bridge script (about 200 KB) is loaded on demand, only once a language other than English is active
        loadGoogleTranslateScript();
        const select = document.querySelector('.goog-te-combo');
        if (select) {
            select.value = targetLang;
            select.dispatchEvent(new Event('change'));
        } else {
            // Poll for Google combo until ready (up to 4s)
            let attempts = 0;
            const interval = setInterval(() => {
                attempts++;
                const combo = document.querySelector('.goog-te-combo');
                if (combo) {
                    combo.value = targetLang;
                    combo.dispatchEvent(new Event('change'));
                    clearInterval(interval);
                } else if (attempts > 40) {
                    clearInterval(interval);
                }
            }, 200);
        }
    }

    // 7. Language Switch Orchestrator
    function switchLanguage(lang, reloadIfNeeded = false) {
        if (!SUPPORTED_LANGUAGES[lang]) return;

        // Set visual loading state on language buttons
        document.querySelectorAll('.lang-selector-btn').forEach(btn => {
            btn.classList.add('loading');
        });

        // Save preference
        setStoredLang(lang);
        if (lang === 'hi') ensureHindiFont();

        // Update html lang & font classes
        document.documentElement.setAttribute('lang', lang);
        document.body.classList.remove('lang-en', 'lang-hi');
        document.body.classList.add('lang-' + lang);

        // Update active UI badges and labels
        updateHeaderSelectorUI(lang);

        // Protect proper nouns
        protectProperNouns();

        // Apply fast curated dictionary
        applyDictionaryTranslations(lang);

        // Trigger Google Translate engine
        triggerGoogleTranslateChange(lang);

        // Remove loading state after brief transition
        setTimeout(() => {
            document.querySelectorAll('.lang-selector-btn').forEach(btn => {
                btn.classList.remove('loading');
            });
        }, 350);

        // Dispatch custom event for dynamic components to listen to
        window.dispatchEvent(new CustomEvent('neotiaLanguageChanged', { detail: { lang } }));
    }

    // 8. Update UI of the Selector Dropdowns in Header & Navbar
    function updateHeaderSelectorUI(lang) {
        const langConfig = SUPPORTED_LANGUAGES[lang] || SUPPORTED_LANGUAGES['en'];

        document.querySelectorAll('.neotia-lang-wrapper, .lang-selector-wrapper').forEach(wrapper => {
            const textEl = wrapper.querySelector('.neotia-lang-text');
            if (textEl) textEl.textContent = langConfig.badge;

            const labelEl = wrapper.querySelector('.lang-current-label, .lang-nav-label');
            const badgeEl = wrapper.querySelector('.lang-current-code, .nav-lang-badge');
            if (labelEl) labelEl.textContent = langConfig.native;
            if (badgeEl) badgeEl.textContent = langConfig.badge;

            // Highlight active option in dropdown
            wrapper.querySelectorAll('.lang-option').forEach(opt => {
                const optLang = opt.getAttribute('data-lang');
                if (optLang === lang) {
                    opt.classList.add('active');
                } else {
                    opt.classList.remove('active');
                }
            });
        });
    }

    // 9. Attach Event Listeners to Dropdown Selectors
    function initLanguageSelectorEvents() {
        // Toggle language dropdowns reliably on click
        document.addEventListener('click', function (e) {
            const toggle = e.target.closest('.neotia-lang-pill, .nav-lang-toggle, .lang-selector-btn, .lang-selector-wrapper [data-bs-toggle="dropdown"]');
            if (toggle) {
                e.preventDefault();
                e.stopPropagation();
                const wrapper = toggle.closest('.neotia-lang-wrapper, .dropdown, .lang-selector-wrapper');
                const menu = wrapper ? wrapper.querySelector('.neotia-lang-menu, .lang-dropdown-menu, .dropdown-menu') : null;
                
                // Close other open language menus first
                document.querySelectorAll('.neotia-lang-menu.show, .lang-dropdown-menu.show').forEach(m => {
                    if (m !== menu) {
                        m.classList.remove('show');
                        const b = m.parentElement ? m.parentElement.querySelector('.neotia-lang-pill, .dropdown-toggle') : null;
                        if (b) b.classList.remove('show');
                    }
                });
                
                if (menu) {
                    const isOpen = menu.classList.contains('show');
                    menu.classList.toggle('show', !isOpen);
                    toggle.classList.toggle('show', !isOpen);
                }
                return;
            }

            // Close language dropdowns on click outside
            if (!e.target.closest('.neotia-lang-wrapper, .lang-selector-wrapper')) {
                document.querySelectorAll('.neotia-lang-menu.show, .lang-dropdown-menu.show').forEach(m => {
                    m.classList.remove('show');
                    const btn = m.parentElement ? m.parentElement.querySelector('.neotia-lang-pill, .dropdown-toggle') : null;
                    if (btn) btn.classList.remove('show');
                });
            }
        });

        // Handle language option selection
        document.addEventListener('click', function (e) {
            const option = e.target.closest('.lang-option');
            if (!option) return;

            e.preventDefault();
            const targetLang = option.getAttribute('data-lang');
            if (targetLang && SUPPORTED_LANGUAGES[targetLang]) {
                switchLanguage(targetLang);

                // Close dropdown
                document.querySelectorAll('.neotia-lang-menu.show, .lang-dropdown-menu.show').forEach(m => {
                    m.classList.remove('show');
                    const btn = m.parentElement ? m.parentElement.querySelector('.neotia-lang-pill, .dropdown-toggle') : null;
                    if (btn) btn.classList.remove('show');
                });
            }
        });
    }

    // 10. MutationObserver for Dynamically Injected Modals & Ajax
    function initDynamicObserver() {
        const observer = new MutationObserver(function (mutations) {
            let hasNewContent = false;
            for (let mutation of mutations) {
                if (mutation.addedNodes.length > 0) {
                    hasNewContent = true;
                    break;
                }
            }
            if (hasNewContent) {
                const currentLang = getStoredLang();
                if (currentLang !== 'en') {
                    protectProperNouns();
                    applyDictionaryTranslations(currentLang);
                }
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
    }

    // 11. Initialization on DOMContentLoaded
    document.addEventListener('DOMContentLoaded', function () {
        resetUnsupportedLang();
        protectProperNouns();
        initLanguageSelectorEvents();

        const activeLang = getStoredLang();
        // English pages never download the Google Translate bridge (Part I5); it loads when Hindi is chosen
        if (activeLang !== 'en') loadGoogleTranslateScript();
        if (activeLang === 'hi') ensureHindiFont();
        document.documentElement.setAttribute('lang', activeLang);
        document.body.classList.add('lang-' + activeLang);
        updateHeaderSelectorUI(activeLang);

        if (activeLang !== 'en') {
            applyDictionaryTranslations(activeLang);
            setTimeout(() => {
                triggerGoogleTranslateChange(activeLang);
            }, 400);
        }

        initDynamicObserver();
    });

    // Expose global controller
    window.NeotiaI18n = {
        switchLanguage: switchLanguage,
        getCurrentLang: getStoredLang,
        languages: SUPPORTED_LANGUAGES,
        dictionary: DICTIONARY
    };

})();
