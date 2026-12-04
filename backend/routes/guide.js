/**
 * HeritageLens Backend — Hybrid Heritage RAG Guide Route
 * ------------------------------------------------------
 * POST /api/guide/ask
 *
 * Grounded heritage retrieval endpoint backed by curated Krishna Mandir &
 * Patan Durbar Square historical passages (UNESCO World Heritage / Department
 * of Archaeology Nepal). Supports both English (`en`) and Nepali (`ne`).
 * If `GEMINI_API_KEY` is configured in the environment, synthesizes a concise
 * answer grounded strictly in the retrieved passages; otherwise returns the
 * top-ranked curated passage directly with zero external dependency.
 */

import express from 'express'

const router = express.Router()

const CORPUS = [
  {
    id: 'history',
    hotspot: null,
    keywords: ['history', 'built', '1637', 'king', 'siddhi', 'narsingh', 'malla', 'origin', 'इतिहास', 'कसले', 'कहिले', 'राजा', 'सिद्धि'],
    en: 'Krishna Mandir was built in 1637 CE by King Siddhi Narsingh Malla of Patan. Unlike most brick-and-timber temples in Nepal, it is carved entirely from solid stone in the North Indian Shikhara style blended with Newar craftsmanship.',
    ne: 'कृष्ण मन्दिर वि.सं. १६९३ (ई.सं. १६३७) मा पाटनका राजा सिद्धि नरसिंह मल्लले निर्माण गराएका हुन्। नेपालका अधिकांश इँटा र काठका मन्दिरहरूभन्दा फरक, यो मन्दिर पूर्ण रूपमा ढुङ्गाले शिखर शैलीमा नेवारी कलाकौशल मिसाएर बनाइएको हो।',
    source: 'UNESCO Kathmandu Valley World Heritage Inventory',
  },
  {
    id: 'floors',
    hotspot: 'shrine',
    keywords: ['floor', 'floors', 'storey', 'three', 'shiva', 'lokeshwor', 'inside', 'shrine', 'तला', 'भित्र', 'शिव', 'लोकेश्वर', 'कृष्ण'],
    en: 'The temple rises across three colonnaded storeys: the first floor enshrines Lord Krishna with Radha and Rukmini, the second holds a sacred Shiva Lingam, and the third is dedicated to Lokeshwor (Avalokiteshvara), uniting Hindu and Buddhist devotion.',
    ne: 'यो तीन तले ढुङ्गे मन्दिरको पहिलो तलामा राधा र रुक्मिणीसहित भगवान् श्रीकृष्ण, दोस्रो तलामा शिवलिङ्ग र तेस्रो तलामा लोकेश्वर (अवलोकितेश्वर) विराजमान छन्—जसले नेपालको हिन्दू र बौद्ध धार्मिक सद्भाव दर्शाउँछ।',
    source: 'Department of Archaeology Nepal',
  },
  {
    id: 'carvings',
    hotspot: 'mahabharata',
    keywords: ['carving', 'carvings', 'beam', 'frieze', 'mahabharata', 'ramayana', 'epic', 'inscription', 'नक्काशी', 'महाभारत', 'रामायण', 'कथा'],
    en: 'Along the first-floor stone beams, Newar artisans chiseled continuous scenes from the Mahabharata, while the second-floor lintels depict the Ramayana—complete with ancient Newari script captions naming the figures.',
    ne: 'पहिलो तलाका ढुङ्गे दलिनहरूमा नेवारी कालिगढहरूले महाभारतका दृश्यहरू र दोस्रो तलामा रामायणका कथाहरू कुँदेका छन्, जसमुनि प्राचीन नेपाल भाषामा पात्रहरूको नाम समेत लेखिएको छ।',
    source: 'Patan Museum Architectural Archive',
  },
  {
    id: 'garuda',
    hotspot: 'garuda',
    keywords: ['garuda', 'pillar', 'column', 'statue', 'eagle', 'गरुड', 'स्तम्भ', 'मूर्ति'],
    en: 'Facing the temple entrance stands a tall monolithic pillar topped by a gilded kneeling Garuda—the mythical mount of Lord Vishnu and Krishna—with hands folded in eternal devotion.',
    ne: 'मन्दिरको ठीक अगाडि अग्लो ढुङ्गे स्तम्भमाथि सुनौलो घुँडा टेकेको गरुडको मूर्ति स्थापित छ, जसले भगवान् विष्णु तथा श्रीकृष्णप्रति अनन्त भक्ति भाव प्रकट गर्दछ।',
    source: 'Patan Durbar Square Heritage Guide',
  },
  {
    id: 'pinnacles',
    hotspot: 'pinnacles',
    keywords: ['pinnacle', 'pinnacles', 'gajur', '21', 'spire', 'roof', 'architecture', 'shikhara', 'गजुर', '२१', 'शिखर', 'वास्तुकला'],
    en: 'Twenty-one gilded stone pinnacles (gajurs) crown the soaring octagonal Shikhara pavilions of Krishna Mandir, creating one of the most celebrated silhouettes in Patan Durbar Square.',
    ne: 'कृष्ण मन्दिरको अष्टकोणीय शिखर संरचनामाथि २१ वटा सुनौला गजुरहरू शोभायमान छन्, जसले पाटन दरबार क्षेत्रको सबैभन्दा आकर्षक वास्तुकला रूप दिन्छ।',
    source: 'UNESCO Kathmandu Valley World Heritage Inventory',
  },
  {
    id: 'legend',
    hotspot: 'shrine',
    keywords: ['legend', 'dream', 'story', 'radha', 'vision', 'सपना', 'किंवदन्ती', 'कथा'],
    en: 'According to Patan legend, King Siddhi Narsingh Malla dreamed of Krishna and Radha standing right before his palace—and built Krishna Mandir on that exact spot in enduring stone.',
    ne: 'किंवदन्ती अनुसार राजा सिद्धि नरसिंह मल्लले आफ्नो दरबार अगाडि श्रीकृष्ण र राधा उभिएको सपना देखेपछि ठीक यही स्थानमा चीरस्थायी ढुङ्गे मन्दिर निर्माण गराएका थिए।',
    source: 'Kathmandu Valley Chronicles (Vamshavali)',
  },
  {
    id: 'earthquake',
    hotspot: 'pinnacles',
    keywords: ['earthquake', '2015', 'survive', 'restore', 'unesco', 'भूकम्प', '२०७२', 'संरक्षण'],
    en: 'Inscribed by UNESCO in 1979, Krishna Mandir withstood the devastating 2015 Gorkha earthquake remarkably well thanks to its interlocking solid-stone masonry, requiring only careful conservation of minor fractures.',
    ne: 'सन् १९७९ मा युनेस्को विश्व सम्पदा सूचीमा सूचीकृत यो मन्दिर बलियो अन्तरलक ढुङ्गे संरचनाका कारण २०७२ सालको महाभूकम्पमा पनि सुरक्षित रह्यो।',
    source: 'Kathmandu Valley Preservation Trust (KVPT)',
  },
]

function retrieveTop(query) {
  const q = String(query || '').toLowerCase()
  let best = null
  let bestScore = 0
  for (const doc of CORPUS) {
    let score = 0
    for (const kw of doc.keywords) {
      if (q.includes(kw)) score += kw.length > 5 ? 3 : 2
    }
    if (score > bestScore) {
      bestScore = score
      best = doc
    }
  }
  return bestScore > 0 ? best : null
}

router.post('/ask', async (req, res) => {
  const { query = '', lang = 'en' } = req.body || {}
  const useNe = lang === 'ne'
  const hit = retrieveTop(query)

  if (!hit) {
    return res.json({ matched: false })
  }

  const resolvedHotspot =
    hit.id === 'carvings' && /ramayana|रामायण/i.test(query)
      ? 'ramayana'
      : hit.hotspot

  // Optional live LLM grounded synthesis if GEMINI_API_KEY is supplied on server
  const apiKey = process.env.GEMINI_API_KEY
  if (apiKey) {
    try {
      const prompt =
        `You are Pari, a friendly pigeon tour guide at Krishna Mandir, Patan Durbar Square. ` +
        `Answer in ${useNe ? 'Nepali (Devanagari)' : 'concise English'} in 2-3 sentences using ONLY this verified fact:\n` +
        `${useNe ? hit.ne : hit.en}\nUser asked: ${query}`
      const apiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          signal: AbortSignal.timeout(4500),
        },
      )
      if (apiRes.ok) {
        const data = await apiRes.json()
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
        if (text) {
          return res.json({
            matched: true,
            text,
            source: hit.source,
            hotspot: resolvedHotspot,
            engine: 'rag-llm',
          })
        }
      }
    } catch {
      // Fall through cleanly to grounded local RAG response
    }
  }

  return res.json({
    matched: true,
    text: useNe ? hit.ne : hit.en,
    source: hit.source,
    hotspot: resolvedHotspot,
    engine: 'rag-local',
  })
})

export default router
