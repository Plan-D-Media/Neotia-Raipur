/*
 * Round 2 speciality content (draft – pending client review).
 * One source for: departments[] fields in data/database(.seed).json, reports/speciality-content.md and the
 * Hindi strings in public/js/i18n-content.js. Apply with: node tools/round2/migrate.js (server stopped).
 *
 * Rules followed (client minutes, 4 Nov): corporate, warm, plain; general and universally true only;
 * no claims, numbers, equipment, success rates or "advanced"; Foetal Medicine says nothing about sex
 * determination; Fertility promises no outcome. Hospital-specific services are marked as pending.
 */

const T = (en, hi) => ({ en, hi });

const PENDING_ITEM = T('Detailed services – to be confirmed by the hospital', 'विस्तृत सेवाएं – अस्पताल द्वारा पुष्टि की जानी है');

const DEFAULT_JOURNEY = [
    { icon: 'fa-calendar-check', title: T('Book', 'बुक करें'), text: T('Choose the speciality and a convenient date online or ask for a callback.', 'ऑनलाइन विशेषज्ञता और सुविधाजनक तारीख चुनें या कॉलबैक का अनुरोध करें।') },
    { icon: 'fa-user-doctor', title: T('Consult', 'परामर्श'), text: T('Meet the doctor, share your history and ask your questions.', 'डॉक्टर से मिलें, अपना स्वास्थ्य इतिहास बताएं और अपने सवाल पूछें।') },
    { icon: 'fa-clipboard-list', title: T('Diagnosis and plan', 'निदान और योजना'), text: T('Any tests are explained first, then a care plan is agreed with you.', 'किसी भी जांच को पहले समझाया जाता है, फिर आपके साथ देखभाल की योजना तय की जाती है।') },
    { icon: 'fa-rotate', title: T('Follow-up', 'फॉलो-अप'), text: T('Review visits to check progress and adjust the plan as needed.', 'प्रगति देखने और ज़रूरत के अनुसार योजना बदलने के लिए समीक्षा मुलाकातें।') }
];

const DEPARTMENTS = {
    'obstetrics-gynaecology': {
        heroImageSide: 'right',
        tagline: T('Care for women at every stage of life.', 'जीवन के हर चरण में महिलाओं की देखभाल।'),
        overview: [
            T('Our Obstetrics and Gynaecology team looks after women from young adulthood through pregnancy, childbirth and menopause.', 'हमारी प्रसूति एवं स्त्री रोग टीम युवावस्था से लेकर गर्भावस्था, प्रसव और रजोनिवृत्ति तक महिलाओं की देखभाल करती है।'),
            T('We offer consultations, diagnosis, treatment and counselling, and plan each woman’s care around her needs.', 'हम परामर्श, निदान, उपचार और काउंसलिंग देते हैं, और हर महिला की देखभाल उसकी ज़रूरतों के अनुसार तय करते हैं।'),
            T('Where a pregnancy needs closer monitoring, our obstetricians work with the hospital’s other teams.', 'जहां गर्भावस्था में अधिक निगरानी की ज़रूरत हो, हमारे प्रसूति विशेषज्ञ अस्पताल की अन्य टीमों के साथ मिलकर काम करते हैं।')
        ],
        careFor: [
            [T('Pregnancy care', 'गर्भावस्था की देखभाल'), T('Check-ups through pregnancy, birth and the weeks after.', 'गर्भावस्था, प्रसव और उसके बाद के हफ्तों में जांच।')],
            [T('High-risk pregnancy', 'उच्च जोखिम वाली गर्भावस्था'), T('Closer monitoring when a pregnancy needs extra attention.', 'जब गर्भावस्था में अतिरिक्त ध्यान की ज़रूरत हो तो नज़दीकी निगरानी।')],
            [T('Period and hormone concerns', 'माहवारी और हार्मोन संबंधी समस्याएं'), T('Irregular, heavy or painful periods and PCOS.', 'अनियमित, अधिक या दर्दभरी माहवारी और PCOS।')],
            [T('Gynaecological surgery', 'स्त्री रोग सर्जरी'), T('Including laparoscopic procedures, where advised.', 'सलाह दिए जाने पर लैप्रोस्कोपिक प्रक्रियाएं भी शामिल।')],
            [T('Diabetes in pregnancy', 'गर्भावस्था में मधुमेह'), T('Care planned with endocrinology and dietetics.', 'एंडोक्रिनोलॉजी और आहार विशेषज्ञों के साथ मिलकर देखभाल की योजना।')],
            [T('Menopause care', 'रजोनिवृत्ति की देखभाल'), T('Support through the changes of midlife.', 'मध्य आयु के बदलावों में सहयोग।')],
            [T('Women’s health check-ups', 'महिला स्वास्थ्य जांच'), T('Routine review even when you feel well.', 'स्वस्थ महसूस करने पर भी नियमित जांच।')]
        ],
        seoTitle: 'Obstetrics & Gynaecology in Raipur | Neotia Bhagirathi',
        seoDescription: 'Obstetrics and gynaecology care in Raipur: pregnancy care, period and hormone concerns, gynaecological surgery and menopause support.'
    },

    'maternity-birthing': {
        heroImageSide: 'right',
        tagline: T('Support through pregnancy, birth and the first days together.', 'गर्भावस्था, प्रसव और साथ के पहले दिनों में सहयोग।'),
        overview: [
            T('Our maternity team cares for you through pregnancy, labour and birth, and in the days that follow.', 'हमारी मातृत्व टीम गर्भावस्था, प्रसव पीड़ा और जन्म के दौरान, और उसके बाद के दिनों में आपकी देखभाल करती है।'),
            T('Obstetricians, midwives and nurses work together so you know what to expect at each step.', 'प्रसूति विशेषज्ञ, दाइयां और नर्सें मिलकर काम करती हैं ताकि आप हर कदम पर जान सकें कि क्या अपेक्षा करें।'),
            T('Your newborn is looked after alongside you by the paediatric team.', 'आपके नवजात की देखभाल बाल रोग टीम आपके साथ ही करती है।')
        ],
        careFor: [
            [T('Antenatal check-ups', 'प्रसव-पूर्व जांच'), T('Regular visits to follow your health and your baby’s growth.', 'आपके स्वास्थ्य और शिशु के विकास पर नज़र रखने के लिए नियमित मुलाकातें।')],
            [T('Birth planning', 'प्रसव की योजना'), T('Talking through your options and preferences before the day.', 'उस दिन से पहले आपके विकल्पों और पसंद पर चर्चा।')],
            [T('Labour and delivery', 'प्रसव पीड़ा और डिलीवरी'), T('Care during labour, normal delivery and caesarean section.', 'प्रसव पीड़ा, सामान्य प्रसव और सिज़ेरियन के दौरान देखभाल।')],
            [T('Care after birth', 'जन्म के बाद देखभाल'), T('Recovery, feeding support and your first check-ups.', 'स्वास्थ्य लाभ, स्तनपान में सहयोग और आपकी पहली जांचें।')],
            [T('Newborn care', 'नवजात देखभाल'), T('Paediatric review of your baby alongside you.', 'आपके साथ ही शिशु की बाल रोग विशेषज्ञ द्वारा जांच।')],
            [PENDING_ITEM, null]
        ],
        seoTitle: 'Maternity & Birthing in Raipur | Neotia Bhagirathi',
        seoDescription: 'Maternity care in Raipur: antenatal check-ups, birth planning, labour and delivery, and care for mother and newborn after birth. Book an appointment.'
    },

    'foetal-medicine': {
        heroImageSide: 'right',
        tagline: T('Looking after your baby’s health before birth.', 'जन्म से पहले आपके शिशु के स्वास्थ्य की देखभाल।'),
        overview: [
            T('Foetal medicine focuses on the health and development of your baby during pregnancy.', 'भ्रूण चिकित्सा गर्भावस्था के दौरान आपके शिशु के स्वास्थ्य और विकास पर ध्यान देती है।'),
            T('Detailed scans and tests help identify pregnancies that need closer attention, and our specialists explain the findings and next steps with you.', 'विस्तृत स्कैन और जांच उन गर्भावस्थाओं को पहचानने में मदद करते हैं जिन्हें अधिक ध्यान की ज़रूरत है, और हमारे विशेषज्ञ निष्कर्ष और अगले कदम आपके साथ समझाते हैं।'),
            T('We work with your obstetrician, neonatologists and paediatric specialists so care is planned ahead of birth.', 'हम आपके प्रसूति विशेषज्ञ, नवजात विशेषज्ञों और बाल रोग विशेषज्ञों के साथ मिलकर काम करते हैं ताकि देखभाल की योजना जन्म से पहले ही बन जाए।')
        ],
        careFor: [
            [T('Prenatal screening', 'प्रसव-पूर्व स्क्रीनिंग'), T('Assessing the chance of certain conditions in early and mid pregnancy.', 'शुरुआती और मध्य गर्भावस्था में कुछ स्थितियों की संभावना का आकलन।')],
            [T('Detailed scans', 'विस्तृत स्कैन'), T('Anomaly, growth and Doppler scans at the recommended stages.', 'निर्धारित चरणों पर एनॉमली, ग्रोथ और डॉप्लर स्कैन।')],
            [T('Foetal echocardiography', 'भ्रूण इकोकार्डियोग्राफी'), T('A detailed look at your baby’s heart.', 'आपके शिशु के हृदय की विस्तृत जांच।')],
            [T('Diagnostic testing', 'नैदानिक जांच'), T('Tests such as chorionic villus sampling or amniocentesis, when advised.', 'सलाह दिए जाने पर कोरियोनिक विलस सैंपलिंग या एमनियोसेंटेसिस जैसी जांच।')],
            [T('Genetic counselling', 'आनुवंशिक परामर्श'), T('Guidance when there is a family history or a screening result to discuss.', 'पारिवारिक इतिहास या किसी स्क्रीनिंग परिणाम पर चर्चा के लिए मार्गदर्शन।')],
            [T('Pregnancies needing closer monitoring', 'अधिक निगरानी वाली गर्भावस्थाएं'), T('Follow-up for conditions in the mother or baby, with delivery planned with the team.', 'मां या शिशु की स्थितियों के लिए फॉलो-अप, और टीम के साथ प्रसव की योजना।')]
        ],
        seoTitle: 'Foetal Medicine in Raipur | Neotia Bhagirathi',
        seoDescription: 'Foetal medicine in Raipur: prenatal screening, detailed pregnancy scans, foetal echocardiography, diagnostic testing and genetic counselling.'
    },

    'womens-health': {
        heroImageSide: 'right',
        tagline: T('Routine check-ups and screening for women’s health.', 'महिला स्वास्थ्य के लिए नियमित जांच और स्क्रीनिंग।'),
        overview: [
            T('Regular check-ups help women look after their health at every age, and can pick up concerns early.', 'नियमित जांच महिलाओं को हर उम्र में अपने स्वास्थ्य का ध्यान रखने में मदद करती है, और समस्याओं को जल्दी पकड़ सकती है।'),
            T('Our gynaecologists offer consultations, screening tests and advice in a private, unhurried setting.', 'हमारे स्त्री रोग विशेषज्ञ निजी और शांत माहौल में परामर्श, स्क्रीनिंग जांच और सलाह देते हैं।'),
            T('Where a result needs follow-up, we explain what it means and plan the next steps with you.', 'जहां किसी परिणाम पर आगे की कार्रवाई ज़रूरी हो, हम उसका मतलब समझाते हैं और आपके साथ अगले कदम तय करते हैं।')
        ],
        careFor: [
            [T('Well-woman check-ups', 'महिला स्वास्थ्य जांच'), T('A routine review of your health, even when you feel well.', 'स्वस्थ महसूस करने पर भी आपके स्वास्थ्य की नियमित समीक्षा।')],
            [T('Cervical screening', 'गर्भाशय ग्रीवा स्क्रीनिंग'), T('Pap smear and related tests as recommended for your age.', 'आपकी उम्र के अनुसार सुझाई गई पैप स्मीयर और संबंधित जांच।')],
            [T('Breast health', 'स्तन स्वास्थ्य'), T('Examination and guidance on when further tests are advised.', 'जांच और यह मार्गदर्शन कि आगे की जांच कब ज़रूरी है।')],
            [T('Menstrual and hormonal concerns', 'माहवारी और हार्मोन संबंधी समस्याएं'), T('Irregular periods, PCOS and changes around menopause.', 'अनियमित माहवारी, PCOS और रजोनिवृत्ति के आसपास के बदलाव।')],
            [T('Preventive advice', 'बचाव की सलाह'), T('Vaccination, nutrition and lifestyle guidance.', 'टीकाकरण, पोषण और जीवनशैली पर मार्गदर्शन।')],
            [PENDING_ITEM, null]
        ],
        seoTitle: 'Women’s Health & Gynae-Onco Screening, Raipur | Neotia',
        seoDescription: 'Women’s health in Raipur: well-woman check-ups, cervical screening, breast health, menstrual and hormonal concerns and preventive advice.'
    },

    'lactation-support': {
        heroImageSide: 'right',
        tagline: T('Help with breastfeeding, from the first feed onwards.', 'पहली फीड से ही स्तनपान में मदद।'),
        overview: [
            T('Breastfeeding is natural, but it does not always come easily.', 'स्तनपान स्वाभाविक है, लेकिन यह हमेशा आसान नहीं होता।'),
            T('Our lactation support helps mothers with positioning, attachment, milk supply and feeding routines, whether your baby is with you or being cared for in the nursery.', 'हमारा स्तनपान सहयोग माताओं को पोज़िशनिंग, लैचिंग, दूध की मात्रा और फीडिंग की दिनचर्या में मदद करता है, चाहे शिशु आपके साथ हो या नर्सरी में देखभाल में।'),
            T('Advice is practical and paced to you and your baby.', 'सलाह व्यावहारिक होती है और आपकी व आपके शिशु की गति के अनुसार दी जाती है।')
        ],
        careFor: [
            [T('Getting started', 'शुरुआत'), T('Help with the first feeds, positioning and attachment.', 'पहली फीड, पोज़िशनिंग और लैचिंग में मदद।')],
            [T('Supply concerns', 'दूध की मात्रा की चिंता'), T('Guidance when milk supply feels low or too high.', 'जब दूध कम या बहुत ज़्यादा लगे तो मार्गदर्शन।')],
            [T('Feeding a premature or unwell baby', 'समय से पहले जन्मे या अस्वस्थ शिशु को दूध पिलाना'), T('Expressing, storing and giving breast milk.', 'दूध निकालना, सुरक्षित रखना और पिलाना।')],
            [T('Sore nipples and discomfort', 'निप्पल में दर्द और असुविधा'), T('Checking the cause and easing feeding.', 'कारण की जांच और फीडिंग को आसान बनाना।')],
            [T('Returning to work', 'काम पर लौटना'), T('Planning expressing and feeding around your routine.', 'आपकी दिनचर्या के अनुसार दूध निकालने और पिलाने की योजना।')],
            [PENDING_ITEM, null]
        ],
        seoTitle: 'Lactation Support in Raipur | Neotia Bhagirathi',
        seoDescription: 'Lactation support in Raipur: help with the first feeds, positioning and attachment, milk supply, feeding a premature baby and returning to work.'
    },

    'fertility-ivf': {
        heroImageSide: 'right',
        tagline: T('Personalised care and clear guidance on your path to parenthood.', 'माता-पिता बनने की राह पर व्यक्तिगत देखभाल और स्पष्ट मार्गदर्शन।'),
        overview: [
            T('Fertility care can feel like a lot to take in.', 'प्रजनन उपचार की जानकारी कभी-कभी भारी लग सकती है।'),
            T('Our team explains your options and plans each step with you, shaped around your medical history, lifestyle and emotional well-being.', 'हमारी टीम आपके विकल्प समझाती है और हर कदम की योजना आपके साथ बनाती है, जो आपके स्वास्थ्य इतिहास, जीवनशैली और भावनात्मक कल्याण के अनुसार होती है।')
        ],
        careFor: [
            [T('Fertility assessment', 'प्रजनन क्षमता का आकलन'), T('Understanding what may be affecting your chances of conceiving.', 'यह समझना कि गर्भधारण की संभावना को क्या प्रभावित कर सकता है।')],
            [T('Your care team', 'आपकी देखभाल टीम'), T('Fertility specialists, reproductive endocrinologists, a genetic specialist, embryologists, nurses and counsellors.', 'प्रजनन विशेषज्ञ, रिप्रोडक्टिव एंडोक्रिनोलॉजिस्ट, एक आनुवंशिक विशेषज्ञ, एम्ब्रियोलॉजिस्ट, नर्सें और काउंसलर।')],
            [T('Personalised treatment plans', 'व्यक्तिगत उपचार योजनाएं'), T('Shaped around your medical history, lifestyle and emotional well-being.', 'आपके स्वास्थ्य इतिहास, जीवनशैली और भावनात्मक कल्याण के अनुसार बनाई गई।')],
            [T('Diagnostic services', 'नैदानिक सेवाएं'), T('Imaging and genetic testing to look for factors that may be affecting fertility.', 'प्रजनन क्षमता को प्रभावित करने वाले कारकों की पहचान के लिए इमेजिंग और आनुवंशिक जांच।')],
            [T('Clear communication', 'स्पष्ट संवाद'), T('Treatment options and financial considerations explained at each step.', 'हर कदम पर उपचार के विकल्प और वित्तीय पहलू समझाए जाते हैं।')],
            [T('Counselling support', 'काउंसलिंग सहयोग'), T('Psychological counselling for the emotional side of fertility care.', 'प्रजनन उपचार के भावनात्मक पक्ष के लिए मनोवैज्ञानिक काउंसलिंग।')]
        ],
        seoTitle: 'Fertility & IVF in Raipur | Neotia Bhagirathi',
        seoDescription: 'Fertility and IVF care in Raipur: fertility assessment, personalised treatment plans, diagnostic services and counselling support, explained step by step.'
    },

    'paediatrics': {
        heroImageSide: 'right',
        tagline: T('Everyday care for infants, children and teenagers.', 'शिशुओं, बच्चों और किशोरों की रोज़मर्रा की देखभाल।'),
        overview: [
            T('Our paediatricians care for children from birth to adolescence, for everyday illnesses as well as long-term conditions.', 'हमारे बाल रोग विशेषज्ञ जन्म से किशोरावस्था तक बच्चों की देखभाल करते हैं, रोज़मर्रा की बीमारियों के साथ-साथ लंबे समय की स्थितियों के लिए भी।'),
            T('Each visit includes time to listen to you and your child, examine, explain and agree a plan.', 'हर मुलाकात में आपकी और आपके बच्चे की बात सुनने, जांच करने, समझाने और योजना तय करने का समय शामिल है।'),
            T('When a child needs a sub-specialist, the referral happens within the same team.', 'जब बच्चे को उप-विशेषज्ञ की ज़रूरत हो, तो रेफरल उसी टीम के भीतर होता है।')
        ],
        careFor: [
            [T('Fever, infections and common illnesses', 'बुखार, संक्रमण और सामान्य बीमारियां'), T('Assessment and treatment for acute illness.', 'तीव्र बीमारी का आकलन और उपचार।')],
            [T('Growth and development', 'विकास और वृद्धि'), T('Monitoring milestones, weight and height over time.', 'समय के साथ माइलस्टोन, वज़न और ऊंचाई की निगरानी।')],
            [T('Nutrition and feeding', 'पोषण और आहार'), T('Guidance for picky eaters, poor weight gain and allergies.', 'कम खाने वाले बच्चों, कम वज़न बढ़ने और एलर्जी के लिए मार्गदर्शन।')],
            [T('Asthma and allergy', 'अस्थमा और एलर्जी'), T('Long-term plans for asthma, eczema and allergies.', 'अस्थमा, एक्ज़िमा और एलर्जी के लिए दीर्घकालिक योजनाएं।')],
            [T('Newborn and infant care', 'नवजात और शिशु देखभाल'), T('Feeding, jaundice and early development checks.', 'आहार, पीलिया और शुरुआती विकास की जांच।')],
            [T('Adolescent health', 'किशोर स्वास्थ्य'), T('Care tailored to teenagers.', 'किशोरों के अनुसार देखभाल।')],
            [T('Immunisation', 'टीकाकरण'), T('Routine and catch-up vaccines, with the Vaccination team.', 'टीकाकरण टीम के साथ नियमित और छूटे हुए टीके।')]
        ],
        seoTitle: 'Paediatrics in Raipur | Neotia Bhagirathi',
        seoDescription: 'Paediatric care in Raipur for infants, children and teenagers: fever and infections, growth and development, nutrition, asthma and allergy, immunisation.'
    },

    'neonatal-intensive-care': {
        heroImageSide: 'right',
        tagline: T('Specialist care for newborns who need extra support.', 'उन नवजातों के लिए विशेष देखभाल जिन्हें अतिरिक्त सहारे की ज़रूरत है।'),
        overview: [
            T('Some babies need extra support in their first days or weeks, whether they are born early, small or unwell.', 'कुछ शिशुओं को पहले दिनों या हफ्तों में अतिरिक्त सहारे की ज़रूरत होती है, चाहे वे समय से पहले, कम वज़न के या अस्वस्थ जन्मे हों।'),
            T('Our neonatologists and neonatal nurses care for them in the neonatal intensive care unit, and keep parents informed and involved.', 'हमारे नवजात विशेषज्ञ और नवजात नर्सें नवजात गहन चिकित्सा इकाई में उनकी देखभाल करते हैं, और माता-पिता को जानकारी देते हुए साथ रखते हैं।'),
            T('Care continues after discharge with follow-up visits.', 'छुट्टी के बाद भी फॉलो-अप मुलाकातों के साथ देखभाल जारी रहती है।')
        ],
        careFor: [
            [T('Premature and low birth-weight babies', 'समय से पहले और कम वज़न के शिशु'), T('Warmth, feeding and breathing support as needed.', 'ज़रूरत के अनुसार गर्माहट, आहार और सांस लेने में सहायता।')],
            [T('Breathing support', 'सांस लेने में सहायता'), T('Help for babies whose lungs need time to mature.', 'उन शिशुओं के लिए मदद जिनके फेफड़ों को परिपक्व होने में समय चाहिए।')],
            [T('Jaundice', 'पीलिया'), T('Monitoring and phototherapy when levels are high.', 'स्तर अधिक होने पर निगरानी और फोटोथेरेपी।')],
            [T('Infections in newborns', 'नवजातों में संक्रमण'), T('Early assessment and treatment.', 'शुरुआती आकलन और उपचार।')],
            [T('Babies needing surgery', 'सर्जरी की ज़रूरत वाले शिशु'), T('Care before and after an operation, with the paediatric surgeons.', 'बाल शल्य चिकित्सकों के साथ ऑपरेशन से पहले और बाद की देखभाल।')],
            [T('Feeding and growth', 'आहार और विकास'), T('Breast milk support and nutrition for small babies.', 'छोटे शिशुओं के लिए मां के दूध में सहयोग और पोषण।')],
            [T('Follow-up after discharge', 'छुट्टी के बाद फॉलो-अप'), T('Development checks as your baby grows.', 'जैसे-जैसे शिशु बढ़ता है, विकास की जांच।')],
            [T('Family-centred care', 'परिवार-केंद्रित देखभाल'), T('Parents informed, involved and supported.', 'माता-पिता को जानकारी, भागीदारी और सहयोग।')]
        ],
        seoTitle: 'Neonatology & NICU in Raipur | Neotia Bhagirathi',
        seoDescription: 'Neonatal intensive care in Raipur for premature, small and unwell newborns: breathing support, jaundice, infections, feeding and follow-up after discharge.'
    },

    'paediatric-intensive-care': {
        heroImageSide: 'right',
        tagline: T('Close monitoring and care for seriously ill children.', 'गंभीर रूप से बीमार बच्चों की नज़दीकी निगरानी और देखभाल।'),
        overview: [
            T('The paediatric intensive care unit cares for children with serious illness or injury, and for those recovering from major surgery.', 'बाल गहन चिकित्सा इकाई गंभीर बीमारी या चोट वाले बच्चों और बड़ी सर्जरी से उबर रहे बच्चों की देखभाल करती है।'),
            T('A team of paediatric intensivists and nurses monitors each child closely and adjusts treatment as they recover.', 'बाल गहन चिकित्सा विशेषज्ञों और नर्सों की टीम हर बच्चे की नज़दीकी निगरानी करती है और स्वास्थ्य लाभ के साथ उपचार में बदलाव करती है।'),
            T('Parents are kept informed and involved throughout.', 'माता-पिता को पूरे समय जानकारी दी जाती है और साथ रखा जाता है।')
        ],
        careFor: [
            [T('Serious infections', 'गंभीर संक्रमण'), T('Including severe pneumonia and sepsis.', 'गंभीर निमोनिया और सेप्सिस सहित।')],
            [T('Breathing difficulty', 'सांस लेने में कठिनाई'), T('Support for children who need help to breathe.', 'उन बच्चों के लिए सहायता जिन्हें सांस लेने में मदद चाहिए।')],
            [T('After major surgery', 'बड़ी सर्जरी के बाद'), T('Close monitoring during recovery.', 'स्वास्थ्य लाभ के दौरान नज़दीकी निगरानी।')],
            [T('Seizures and neurological emergencies', 'दौरे और तंत्रिका संबंधी आपात स्थितियां'), T('Stabilisation and ongoing care.', 'स्थिरीकरण और निरंतर देखभाल।')],
            [T('Severe dehydration and metabolic problems', 'गंभीर निर्जलीकरण और चयापचय समस्याएं'), T('Fluid, electrolyte and glucose management.', 'तरल, इलेक्ट्रोलाइट और ग्लूकोज़ का प्रबंधन।')],
            [PENDING_ITEM, null]
        ],
        seoTitle: 'Paediatric Intensive Care (PICU) in Raipur | Neotia',
        seoDescription: 'Paediatric intensive care in Raipur for children with serious infections, breathing difficulty, seizures, dehydration and recovery after major surgery.'
    },

    'paediatric-surgery': {
        heroImageSide: 'right',
        tagline: T('Surgical care for children, from newborns to teenagers.', 'नवजातों से किशोरों तक बच्चों की शल्य चिकित्सा देखभाल।'),
        overview: [
            T('Our paediatric surgeons treat conditions that need an operation, from birth through adolescence.', 'हमारे बाल शल्य चिकित्सक जन्म से किशोरावस्था तक उन स्थितियों का इलाज करते हैं जिनमें ऑपरेशन की ज़रूरत होती है।'),
            T('Keyhole techniques are used where suitable, and every family is talked through the procedure, the recovery and what to watch for at home.', 'जहां उपयुक्त हो वहां कीहोल तकनीक का उपयोग किया जाता है, और हर परिवार को प्रक्रिया, स्वास्थ्य लाभ और घर पर किन बातों का ध्यान रखना है, यह समझाया जाता है।'),
            T('Newborns needing surgery are cared for together with the neonatal team.', 'सर्जरी की ज़रूरत वाले नवजातों की देखभाल नवजात टीम के साथ मिलकर की जाती है।')
        ],
        careFor: [
            [T('Hernia and hydrocele', 'हर्निया और हाइड्रोसील'), T('Common day-care procedures in children.', 'बच्चों में आम डे-केयर प्रक्रियाएं।')],
            [T('Undescended testis and hypospadias', 'अनुत्तरित वृषण और हाइपोस्पेडियास'), T('Corrective surgery at the recommended age.', 'निर्धारित उम्र पर सुधारात्मक सर्जरी।')],
            [T('Appendicitis and abdominal emergencies', 'अपेंडिसाइटिस और पेट की आपात स्थितियां'), T('Prompt assessment and treatment.', 'त्वरित आकलन और उपचार।')],
            [T('Conditions present at birth', 'जन्म से मौजूद स्थितियां'), T('Planned surgery for congenital conditions, with the NICU team.', 'NICU टीम के साथ जन्मजात स्थितियों के लिए नियोजित सर्जरी।')],
            [T('Keyhole surgery', 'कीहोल सर्जरी'), T('Laparoscopic and thoracoscopic procedures where suitable.', 'जहां उपयुक्त हो, लैप्रोस्कोपिक और थोरैकोस्कोपिक प्रक्रियाएं।')],
            [T('Lumps, cysts and swellings', 'गांठ, सिस्ट और सूजन'), T('Assessment and removal when needed.', 'आकलन और ज़रूरत पड़ने पर निकालना।')],
            [T('Injuries', 'चोटें'), T('Surgical care for children after an accident.', 'दुर्घटना के बाद बच्चों की शल्य चिकित्सा देखभाल।')]
        ],
        seoTitle: 'Paediatric Surgery in Raipur | Neotia Bhagirathi',
        seoDescription: 'Paediatric surgery in Raipur: hernia and hydrocele, undescended testis, appendicitis, conditions present at birth, keyhole surgery and injuries.'
    },

    'vaccination': {
        heroImageSide: 'right',
        tagline: T('Protecting your child’s health, one visit at a time.', 'हर मुलाकात के साथ आपके बच्चे के स्वास्थ्य की सुरक्षा।'),
        overview: [
            T('Vaccines protect children from serious infections, and the schedule starts at birth.', 'टीके बच्चों को गंभीर संक्रमणों से बचाते हैं, और यह कार्यक्रम जन्म से शुरू होता है।'),
            T('Our paediatric team gives routine vaccines, catches up missed doses and keeps a record for you.', 'हमारी बाल रोग टीम नियमित टीके लगाती है, छूटी हुई खुराकें पूरी करती है और आपके लिए रिकॉर्ड रखती है।'),
            T('Each visit is also a chance to check your child’s growth and answer your questions.', 'हर मुलाकात आपके बच्चे के विकास की जांच करने और आपके सवालों के जवाब देने का भी अवसर है।')
        ],
        careFor: [
            [T('Routine childhood vaccines', 'नियमित बचपन के टीके'), T('Given as per the national immunisation schedule.', 'राष्ट्रीय टीकाकरण कार्यक्रम के अनुसार।')],
            [T('Catch-up vaccination', 'छूटे हुए टीके'), T('A plan for doses that were missed or delayed.', 'छूटी या देर हुई खुराकों के लिए योजना।')],
            [T('Seasonal vaccines', 'मौसमी टीके'), T('Including the annual flu vaccine.', 'वार्षिक फ्लू टीके सहित।')],
            [T('Adolescent vaccines', 'किशोरों के टीके'), T('Boosters and vaccines recommended in the teenage years.', 'किशोरावस्था में सुझाए गए बूस्टर और टीके।')],
            [T('Vaccination records', 'टीकाकरण रिकॉर्ड'), T('A card and reminders for the next dose.', 'कार्ड और अगली खुराक के लिए रिमाइंडर।')],
            [T('Growth checks at each visit', 'हर मुलाकात पर विकास की जांच'), T('Weight, height and development.', 'वज़न, ऊंचाई और विकास।')]
        ],
        journey: [
            { icon: 'fa-calendar-check', title: T('Book', 'बुक करें'), text: T('Choose a date for the due vaccine, or ask us which one is next.', 'नियत टीके के लिए तारीख चुनें, या हमसे पूछें कि अगला कौन सा है।') },
            { icon: 'fa-stethoscope', title: T('Check-up', 'जांच'), text: T('A quick health and growth check before the vaccine.', 'टीके से पहले स्वास्थ्य और विकास की त्वरित जांच।') },
            { icon: 'fa-syringe', title: T('Vaccine', 'टीका'), text: T('Given by the paediatric team, with a short wait afterwards.', 'बाल रोग टीम द्वारा लगाया जाता है, उसके बाद थोड़ी देर प्रतीक्षा।') },
            { icon: 'fa-bell', title: T('Next dose', 'अगली खुराक'), text: T('Your record is updated and the next date is noted.', 'आपका रिकॉर्ड अपडेट किया जाता है और अगली तारीख नोट की जाती है।') }
        ],
        seoTitle: 'Vaccination & Immunisation in Raipur | Neotia Bhagirathi',
        seoDescription: 'Child vaccination in Raipur: routine vaccines as per the national schedule, catch-up doses, seasonal and adolescent vaccines, records and growth checks.'
    },

    'diagnostics': {
        heroImageSide: 'right',
        tagline: T('Scans and tests, with results explained by your doctor.', 'स्कैन और जांच, जिनके परिणाम आपके डॉक्टर समझाते हैं।'),
        overview: [
            T('Diagnostics support every speciality in the hospital, from a routine blood test to an ultrasound or MRI scan.', 'नैदानिक सेवाएं अस्पताल की हर विशेषज्ञता का सहयोग करती हैं, सामान्य रक्त जांच से लेकर अल्ट्रासाउंड या MRI स्कैन तक।'),
            T('Tests are done in a calm, child-friendly setting, and reports go to your treating doctor, who explains what they mean.', 'जांच शांत, बच्चों के अनुकूल माहौल में की जाती है, और रिपोर्ट आपके इलाज करने वाले डॉक्टर के पास जाती है, जो उनका मतलब समझाते हैं।'),
            T('Please bring your doctor’s request and earlier reports to your appointment.', 'कृपया अपने अपॉइंटमेंट पर डॉक्टर की पर्ची और पुरानी रिपोर्ट साथ लाएं।')
        ],
        careFor: [
            [T('Ultrasound (USG)', 'अल्ट्रासाउंड (USG)'), T('Including pregnancy and paediatric scans.', 'गर्भावस्था और बच्चों के स्कैन सहित।')],
            [T('CT scan', 'CT स्कैन'), T('As advised by your doctor.', 'आपके डॉक्टर की सलाह के अनुसार।')],
            [T('MRI scan', 'MRI स्कैन'), T('As advised by your doctor.', 'आपके डॉक्टर की सलाह के अनुसार।')],
            [T('Laboratory tests', 'प्रयोगशाला जांच'), T('Blood, urine and other routine tests.', 'खून, पेशाब और अन्य नियमित जांच।')],
            [T('Reports', 'रिपोर्ट'), T('Sent to your treating doctor, who explains the results.', 'आपके इलाज करने वाले डॉक्टर को भेजी जाती हैं, जो परिणाम समझाते हैं।')],
            [PENDING_ITEM, null]
        ],
        journey: [
            { icon: 'fa-calendar-check', title: T('Book', 'बुक करें'), text: T('Book the test your doctor has advised, or ask for a callback.', 'डॉक्टर द्वारा सुझाई गई जांच बुक करें, या कॉलबैक का अनुरोध करें।') },
            { icon: 'fa-clipboard-check', title: T('Prepare', 'तैयारी'), text: T('We tell you about fasting or other preparation in advance.', 'हम आपको उपवास या अन्य तैयारी के बारे में पहले से बताते हैं।') },
            { icon: 'fa-microscope', title: T('Test or scan', 'जांच या स्कैन'), text: T('Done by the diagnostics team, with a parent present for children.', 'नैदानिक टीम द्वारा, बच्चों के साथ अभिभावक की मौजूदगी में।') },
            { icon: 'fa-file-medical', title: T('Report', 'रिपोर्ट'), text: T('Your treating doctor goes through the results with you.', 'आपके इलाज करने वाले डॉक्टर आपके साथ परिणाम देखते हैं।') }
        ],
        seoTitle: 'Diagnostics: USG, CT-MRI & Lab in Raipur | Neotia',
        seoDescription: 'Diagnostics in Raipur: ultrasound, CT and MRI scans and laboratory tests for women and children, with reports explained by your treating doctor.'
    },

    'emergency': {
        heroImageSide: 'right',
        tagline: T('Urgent care for women and children, when it cannot wait.', 'महिलाओं और बच्चों के लिए तत्काल देखभाल, जब इंतज़ार संभव न हो।'),
        overview: [
            T('Our emergency service is for women and children who need urgent medical attention.', 'हमारी आपातकालीन सेवा उन महिलाओं और बच्चों के लिए है जिन्हें तत्काल चिकित्सा की ज़रूरत है।'),
            T('Patients are assessed on arrival so that the most serious cases are seen first, and the on-duty team involves the relevant specialist when needed.', 'पहुंचते ही मरीज़ों का आकलन किया जाता है ताकि सबसे गंभीर मामलों को पहले देखा जाए, और ज़रूरत पड़ने पर ड्यूटी टीम संबंधित विशेषज्ञ को शामिल करती है।'),
            T('For a life-threatening emergency, call for an ambulance or come straight to the hospital.', 'जानलेवा आपात स्थिति में एम्बुलेंस बुलाएं या सीधे अस्पताल आएं।')
        ],
        careFor: [
            [T('Breathing difficulty', 'सांस लेने में कठिनाई'), T('In children and adults.', 'बच्चों और वयस्कों में।')],
            [T('High fever and seizures', 'तेज़ बुखार और दौरे'), T('Especially in infants and young children.', 'विशेष रूप से शिशुओं और छोटे बच्चों में।')],
            [T('Injuries and accidents', 'चोटें और दुर्घटनाएं'), T('Cuts, fractures and falls.', 'कटना, फ्रैक्चर और गिरना।')],
            [T('Pregnancy emergencies', 'गर्भावस्था की आपात स्थितियां'), T('Bleeding, severe pain or reduced baby movements.', 'रक्तस्राव, तेज़ दर्द या शिशु की हलचल कम होना।')],
            [T('Severe vomiting and dehydration', 'गंभीर उल्टी और निर्जलीकरण'), T('Assessment and fluids when needed.', 'आकलन और ज़रूरत पड़ने पर तरल पदार्थ।')],
            [PENDING_ITEM, null]
        ],
        journey: [
            { icon: 'fa-truck-medical', title: T('Arrive', 'पहुंचें'), text: T('Come straight to the emergency entrance, or call for an ambulance.', 'सीधे आपातकालीन प्रवेश द्वार पर आएं, या एम्बुलेंस बुलाएं।') },
            { icon: 'fa-heart-pulse', title: T('Assessment', 'आकलन'), text: T('A nurse or doctor checks how urgent the condition is.', 'नर्स या डॉक्टर जांचते हैं कि स्थिति कितनी गंभीर है।') },
            { icon: 'fa-kit-medical', title: T('Treatment', 'उपचार'), text: T('Care starts straight away, with specialists called in as needed.', 'देखभाल तुरंत शुरू होती है, ज़रूरत के अनुसार विशेषज्ञ बुलाए जाते हैं।') },
            { icon: 'fa-rotate', title: T('Follow-up', 'फॉलो-अप'), text: T('Admission or a follow-up appointment is arranged before you leave.', 'जाने से पहले भर्ती या फॉलो-अप अपॉइंटमेंट की व्यवस्था की जाती है।') }
        ],
        seoTitle: 'Emergency Care for Women & Children, Raipur | Neotia',
        seoDescription: 'Emergency care in Raipur for women and children: breathing difficulty, high fever and seizures, injuries, pregnancy emergencies and dehydration.'
    }
};

// Shared UI strings on the speciality template and the pages built in this round (Hindi for i18n.js)
const UI = [
    T('Overview', 'परिचय'),
    T('What we care for', 'हम किन बातों की देखभाल करते हैं'),
    T('Your care journey', 'आपकी देखभाल की यात्रा'),
    T('Our doctors', 'हमारे डॉक्टर'),
    T('Experience our facility', 'हमारी सुविधा देखें'),
    T('Frequently Asked Questions', 'अक्सर पूछे जाने वाले प्रश्न'),
    T('Ready to book?', 'बुक करने के लिए तैयार?'),
    T('Choose a date online, or ask us to call you back.', 'ऑनलाइन तारीख चुनें, या हमें कॉलबैक के लिए कहें।'),
    T('Book An Appointment', 'अपॉइंटमेंट बुक करें'),
    T('Request a Callback', 'कॉलबैक का अनुरोध करें'),
    T('Quick Booking', 'त्वरित बुकिंग'),
    T('Book an appointment', 'अपॉइंटमेंट बुक करें'),
    T('Your details', 'आपका विवरण'),
    T('Appointment details', 'अपॉइंटमेंट विवरण'),
    T('Patient Name', 'मरीज़ का नाम'),
    T('Mobile', 'मोबाइल'),
    T('Email Id', 'ईमेल'),
    T('Speciality', 'विशेषज्ञता'),
    T('Doctor', 'डॉक्टर'),
    T('Preferred date', 'पसंदीदा तारीख'),
    T('Any Doctor', 'कोई भी डॉक्टर'),
    T('Select Doctor', 'डॉक्टर चुनें'),
    T('Next →', 'आगे →'),
    T('← Back', '← पीछे'),
    T('Submit Request', 'अनुरोध भेजें'),
    T('Placeholder – content to be provided', 'प्लेसहोल्डर – सामग्री दी जानी है'),
    T('Facility photos and video will appear here once the hospital shares them.', 'अस्पताल द्वारा साझा किए जाने पर यहां सुविधा की तस्वीरें और वीडियो दिखाई देंगे।'),
    T('View all doctors', 'सभी डॉक्टर देखें'),
    T('View Profile', 'प्रोफ़ाइल देखें'),
    T('Home', 'होम'),
    T('Specialities', 'विशेषज्ञताएं'),
    T('Events & Outreach', 'कार्यक्रम और आउटरीच'),
    T('Find care by speciality', 'विशेषज्ञता के अनुसार देखभाल खोजें'),
    T('Woman Care', 'महिला देखभाल'),
    T('Child Care', 'शिशु देखभाल'),
    T('Support', 'सहायक सेवाएं'),
    T('Availability', 'उपलब्धता'),
    T('Doctor timings and days may vary as per hospital policy.', 'अस्पताल की नीति के अनुसार डॉक्टर के समय और दिन बदल सकते हैं।'),
    T('Experience', 'अनुभव'),
    T('Languages', 'भाषाएं'),
    T('Qualifications', 'योग्यताएं'),
    T('Clinical expertise', 'नैदानिक विशेषज्ञता'),
    T('Education and experience', 'शिक्षा और अनुभव'),
    T('Education', 'शिक्षा'),
    T('Awards & Accolades', 'पुरस्कार और सम्मान'),
    T('Awards and accolades will appear here once the hospital shares them.', 'अस्पताल द्वारा साझा किए जाने पर यहां पुरस्कार और सम्मान दिखाई देंगे।'),
    T('About the doctor', 'डॉक्टर के बारे में'),
    T('Other doctors in this speciality', 'इस विशेषज्ञता के अन्य डॉक्टर'),
    T('Awards', 'पुरस्कार'),
    T('Upcoming events', 'आगामी कार्यक्रम'),
    T('Past events', 'पिछले कार्यक्रम'),
    T('There are no events announced at the moment. Please check back soon.', 'फिलहाल कोई कार्यक्रम घोषित नहीं है। कृपया जल्द ही दोबारा देखें।'),
    T('Learn more', 'और जानें'),
    T('Details to be confirmed', 'विवरण की पुष्टि की जानी है'),
    T('Search results', 'खोज परिणाम'),
    T('Search for a doctor or speciality', 'डॉक्टर या विशेषज्ञता खोजें'),
    T('Search', 'खोजें'),
    T('Did you mean', 'क्या आपका मतलब था'),
    T('No results found.', 'कोई परिणाम नहीं मिला।'),
    T('Try a doctor’s name, a speciality or a common word such as pregnancy, vaccine or scan.', 'किसी डॉक्टर का नाम, विशेषज्ञता या गर्भावस्था, टीका या स्कैन जैसा सामान्य शब्द आज़माएं।'),
    T('Browse all specialities', 'सभी विशेषज्ञताएं देखें'),
    T('Doctors', 'डॉक्टर'),
    T('Previous slide', 'पिछली स्लाइड'),
    T('Next slide', 'अगली स्लाइड'),
    T('Pause', 'रोकें'),
    T('Play', 'चलाएं'),
    T('Hero image – woman receiving care – to be supplied by the hospital', 'हीरो छवि – देखभाल प्राप्त करती महिला – अस्पताल द्वारा दी जानी है'),
    T('PCOS awareness class – details to be confirmed', 'PCOS जागरूकता कक्षा – विवरण की पुष्टि की जानी है'),
    T('Children’s Day vaccination drive – details to be confirmed', 'बाल दिवस टीकाकरण अभियान – विवरण की पुष्टि की जानी है'),
    T('Campaign', 'अभियान'),
    T('Award title – to be provided', 'पुरस्कार का नाम – दिया जाना है'),
    T('Book an Appointment', 'अपॉइंटमेंट बुक करें'),
    T('Choose the speciality, pick a doctor and a date. Our team will call to confirm.', 'विशेषज्ञता चुनें, डॉक्टर और तारीख चुनें। हमारी टीम पुष्टि के लिए कॉल करेगी।')
];

module.exports = { DEPARTMENTS, UI, DEFAULT_JOURNEY, PENDING_ITEM };
