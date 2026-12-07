/**
 * HeritageLens — Pari the Pigeon Guide: Knowledge Brain & Conversation Engine
 * ============================================================================
 * Self-contained heritage tour-guide brain for Krishna Mandir & Patan Durbar
 * Square. Handles:
 *   • Stop-by-stop guided narrations synced to TOUR_CONFIG.move.waypoints
 *   • Rich Q&A across 18+ historical, architectural, cultural, and folklore topics
 *   • Live scene awareness (current waypoint, weather mode, navigation mode)
 *   • Natural-language scene actions (fly to a stop, change weather, toggle walk)
 *   • Interactive 3-question Krishna Mandir heritage quiz with score tracking
 *   • Playful pigeon pet interactions (feeding grains, petting, fun secrets)
 */

export const GUIDE_PROFILE = {
  name: 'Pari',
  title: 'Patan Messenger Pigeon · Heritage Guide',
  greeting:
    'Coo~ Namaste, traveler! I’m Pari, your feathered guide to Krishna Mandir and Patan Durbar Square. Tap me in the courtyard, toss me some grains, ask me anything—or let me fly ahead and lead you around!',
  greetingNe:
    'कु–कु~ नमस्ते! म परी हुँ, पाटन दरबार स्क्वायर र कृष्ण मन्दिरको तपाईंको मार्गदर्शक परेवा। मलाई दाना खुवाउनुहोस्, इतिहास सोध्नुहोस्, वा मसँगै अर्को स्थानमा घुम्न जानुहोस्!',
};

/** Stop-by-stop narrations matching TOUR_CONFIG.move.waypoints (indices 0..4). */
export const WAYPOINT_STORIES = [
  {
    index: 0,
    name: 'Front approach',
    title: 'Welcome to Krishna Mandir',
    text:
      'Here we are at the Front Approach! Rising right before us is Krishna Mandir—built in 1637 CE by King Siddhi Narsingh Malla. Unlike almost every other monument in the Kathmandu Valley made of brick and carved wood, this entire masterpiece is carved from solid grey stone in the soaring North Indian Shikhara style, blended with exquisite Newar craftsmanship.',
    followUps: ['Why stone instead of wood?', 'Tell me the dream legend', 'Fly to The Steps →'],
  },
  {
    index: 1,
    name: 'The steps',
    title: 'Three Sacred Storeys & Garuda',
    text:
      'Look closely at the three open colonnaded storeys rising above these steps! Each level honors a different aspect of Nepal’s sacred harmony: the first floor houses Lord Krishna flanked by Radha and Rukmini; the second floor enshrines Lord Shiva as a sacred Lingam; and the third floor holds Lokeshwor (Avalokiteshvara), uniting Hindu and Buddhist devotion under one roof. Just out front, a stone pillar holds the kneeling Garuda gazing forever toward Krishna.',
    followUps: ['What are the beam carvings?', 'Tell me about Krishnastami', 'Fly to North Corner →'],
  },
  {
    index: 2,
    name: 'North corner',
    title: 'Epics Carved in Living Stone',
    text:
      'Glide your eyes along the stone beams beneath the first and second floor eaves! Master Newar artisans chiseled continuous narrative friezes straight into the rock: the first-floor beams retell the Mahabharata war, while the second-floor beams depict the epic Ramayana—complete with delicate Newari inscriptions identifying the heroes! It’s like a stone comic book from 1637.',
    followUps: ['Who carved this temple?', 'How many pinnacles are on top?', 'Fly to East Side →'],
  },
  {
    index: 3,
    name: 'East side',
    title: 'Twenty-One Gilded Pinnacles',
    text:
      'From the East Side, count the graceful curved spires soaring into the sky—there are 21 gilded stone pinnacles (gajurs) crowning the temple! Around us stretches Patan Durbar Square, a UNESCO World Heritage Site and the historic royal palace complex of Lalitpur, the “City of Fine Arts.” My pigeon ancestors have roosted on these cornices for nearly four hundred years!',
    followUps: ['Did it survive the 2015 earthquake?', 'Tell me about Patan pigeons', 'Fly to South Corner →'],
  },
  {
    index: 4,
    name: 'South corner',
    title: 'A Royal Dream & Enduring Resilience',
    text:
      'Legend says King Siddhi Narsingh Malla dreamed of Krishna and Radha standing right on this spot—and when he woke, he built Krishna Mandir here in stone so it would endure for ages. Every Krishnastami, thousands of devotees gather with glowing butter lamps and midnight chants. Even during the devastating 2015 earthquake, its interlocking stone construction stood remarkably strong!',
    followUps: ['Quiz me on Krishna Mandir!', 'Switch to dawn sky', 'Back to Front Approach'],
  },
];

export const QUICK_TOPICS = [
  { label: 'History', query: 'Tell me the history of Krishna Mandir' },
  { label: '3 Floors', query: 'What is inside the three floors?' },
  { label: 'Carvings', query: 'Tell me about the stone carvings' },
  { label: 'Legend', query: 'Tell me the legend of how it was built' },
  { label: '21 Spires', query: 'Tell me about the architecture and pinnacles' },
  { label: 'Quiz me!', query: 'Start a quiz' },
  { label: 'Fun fact', query: 'Tell me a secret fun fact' },
];

export const QUIZ_QUESTIONS = [
  {
    question: 'In what year was Krishna Mandir completed by King Siddhi Narsingh Malla?',
    options: ['1482 CE', '1637 CE', '1769 CE'],
    answerIndex: 1,
    explanation:
      'Spot on! King Siddhi Narsingh Malla completed Krishna Mandir in 1637 CE during the golden age of the Malla dynasty in Patan.',
    wrongNote:
      'Close flap! It was actually completed in 1637 CE by King Siddhi Narsingh Malla.',
  },
  {
    question: 'Which two great epics are carved into the stone beams of the first and second floors?',
    options: [
      'Mahabharata & Ramayana',
      'Iliad & Odyssey',
      'Vedas & Upanishads',
    ],
    answerIndex: 0,
    explanation:
      'Brilliant eyes! The first-floor beams narrate the Mahabharata and the second-floor beams depict the Ramayana—labeled in classic Newari script.',
    wrongNote:
      'Good guess! The carved friezes depict the Mahabharata (first floor) and the Ramayana (second floor).',
  },
  {
    question: 'How many gilded stone pinnacles (gajurs) crown the soaring Shikhara roof of Krishna Mandir?',
    options: ['9 pinnacles', '15 pinnacles', '21 pinnacles'],
    answerIndex: 2,
    explanation:
      'Twenty-one! Twenty-one gleaming pinnacles rise above its three sacred storeys—one of the most iconic silhouettes in Nepal.',
    wrongNote:
      'Not quite—look up and count! There are 21 gilded stone pinnacles crowning Krishna Mandir.',
  },
];

const FUN_FACTS = [
  'Fun pigeon-eye secret: Because my cousins and I perch up near the 21 pinnacles, we get the best view of the third-floor Lokeshwor shrine—proof of how deeply Hindu and Buddhist traditions intertwine in Patan!',
  'Did you know? The stone used for Krishna Mandir was quarried and hand-chiseled so tightly with interlocking joints that it resisted the massive 2015 earthquake far better than many surrounding brick shrines.',
  'Look closely at the narrative beams: the Newar sculptors actually carved miniature labels in ancient Nepal Bhasa (Newari) script right under the Mahabharata and Ramayana scenes so visitors could read along!',
  'Here’s a royal secret: King Siddhi Narsingh Malla wasn’t just a builder—he was a poet, ascetic, and devotee who wrote devotional hymns and was said to meditate in the palace courtyard on freezing winter nights.',
  'In Patan Durbar Square, feeding pigeons in the morning is considered an act of kindness and good merit—so whenever you toss me a few grains, you’re carrying on a centuries-old local tradition!',
];

const KNOWLEDGE_ENTRIES = [
  {
    id: 'history',
    keywords: ['history', 'built', 'when', 'who', 'king', 'siddhi', 'malla', '1637', 'century', 'old', 'origin', 'founded'],
    mood: 'talk',
    response:
      'Krishna Mandir was commissioned in 1637 CE by King Siddhi Narsingh Malla of Patan (Lalitpur). It marks the zenith of Malla-era artistic patronage and stands as the very first and most celebrated stone Shikhara temple built in Nepal. Centuries later, it remains the beating spiritual heart of Patan Durbar Square, a UNESCO World Heritage Site.',
    followUps: ['Tell me the dream legend', 'Why stone instead of wood?', 'Quiz me!'],
  },
  {
    id: 'legend',
    keywords: ['legend', 'dream', 'story', 'myth', 'folklore', 'radha', 'vision', 'why here'],
    mood: 'happy',
    response:
      'Ah, my favorite bedtime story! One night, King Siddhi Narsingh Malla dreamed that Lord Krishna and his beloved Radha appeared standing together right in front of his royal palace. Taking it as a divine blessing, the king ordered a magnificent stone temple to be raised on the exact spot of his vision—and Krishna Mandir has watched over the square ever since.',
    followUps: ['What is inside the 3 floors?', 'Tell me about Krishnastami', 'Fly to The Steps →'],
  },
  {
    id: 'architecture',
    hotspot: 'pinnacles',
    keywords: ['architecture', 'shikhara', 'stone', 'wood', 'brick', 'pinnacle', 'gajur', '21', 'spire', 'roof', 'design', 'octagonal', 'style', 'tall', 'height', 'गजुर', '२१', 'शिखर', 'वास्तुकला'],
    mood: 'talk',
    response:
      'Most historic temples in Nepal use tiered brick-and-timber pagoda roofs, but Krishna Mandir breaks the mold! Built completely of carved stone, it fuses North Indian Shikhara geometry with Newar proportion and detailing. Its octagonal three-storey structure is crowned by 21 gilded stone pinnacles (gajurs) that gleam at sunrise and catch the moonlight at night.',
    responseNe:
      'नेपालका धेरैजसो मन्दिरहरू इँटा र काठको प्यागोडा शैलीमा छन्, तर कृष्ण मन्दिर पूर्ण रूपमा ढुङ्गाले शिखर शैलीमा बनेको छ। यसको तीन तले अष्टकोणीय संरचनामाथि २१ वटा सुनौला गजुरहरू शोभायमान छन्।',
    followUps: ['Tell me about the stone carvings', 'Did it survive the earthquake?', 'Switch to dawn sky'],
  },
  {
    id: 'floors',
    hotspot: 'shrine',
    keywords: ['floor', 'floors', 'storey', 'storeys', 'inside', 'shrine', 'shiva', 'lokeshwor', 'krishna', 'deity', 'god', 'gods', 'buddhist', 'hindu', 'तला', 'भित्र', 'शिव', 'लोकेश्वर'],
    mood: 'talk',
    response:
      'Each of the temple’s three storeys holds a distinct sanctuary: the 1st floor enshrines Lord Krishna flanked by Radha and Rukmini; the 2nd floor holds a sacred Shiva Lingam; and the 3rd floor is dedicated to Lokeshwor (Avalokiteshvara). Together, those three levels celebrate the harmonious blend of Hinduism and Buddhism unique to the Kathmandu Valley.',
    responseNe:
      'मन्दिरका तीनै तलामा विशेष धार्मिक महत्त्व छ: पहिलो तलामा राधा–रुक्मिणीसहित श्रीकृष्ण, दोस्रो तलामा शिवलिङ्ग र तेस्रो तलामा लोकेश्वर (अवलोकितेश्वर) विराजमान छन्।',
    followUps: ['What are the beam carvings?', 'Tell me about the Garuda pillar', 'Fly to North Corner →'],
  },
  {
    id: 'carvings',
    hotspot: 'mahabharata',
    keywords: ['carving', 'carvings', 'beam', 'beams', 'frieze', 'mahabharata', 'ramayana', 'epic', 'epics', 'art', 'sculpture', 'inscription', 'newari', 'craft', 'नक्काशी', 'महाभारत', 'रामायण'],
    mood: 'happy',
    response:
      'Look up under the stone eaves! Along the first-floor lintels, master Newar sculptors carved dramatic episodes from the Mahabharata, while the second-floor beams tell the story of the Ramayana. Even more astonishing, tiny Newari inscriptions beneath the scenes identify the characters—a permanent storybook chiseled into rock nearly 400 years ago!',
    responseNe:
      'ढुङ्गे दलिनहरूमा हेर्नुहोस्! पहिलो तलामा महाभारत र दोस्रो तलामा रामायणका अद्भुत दृश्यहरू कुँदिएका छन्, जसमुनि प्राचीन नेपाल भाषामा पात्रहरूको नाम समेत लेखिएको छ।',
    followUps: ['How many pinnacles are on top?', 'Tell me a secret fun fact', 'Quiz me!'],
  },
  {
    id: 'garuda',
    hotspot: 'garuda',
    keywords: ['garuda', 'pillar', 'column', 'statue', 'bird', 'mount', 'vahana', 'गरुड', 'स्तम्भ'],
    mood: 'happy',
    response:
      'Just in front of Krishna Mandir rises a tall stone pillar topped by a gilded kneeling Garuda—the mythical eagle-like mount of Lord Vishnu and Krishna—with hands folded in eternal devotion toward the sanctum. Between us birds, Garuda is basically the royal cousin I look up to!',
    responseNe:
      'मन्दिरको ठीक अगाडि अग्लो ढुङ्गे स्तम्भमाथि सुनौलो घुँडा टेकेको गरुडको मूर्ति स्थापित छ, जसले भगवान् श्रीकृष्णप्रति अनन्त भक्ति भाव प्रकट गर्दछ।',
    followUps: ['Tell me about the 3 floors', 'Tell me about Patan pigeons'],
  },
  {
    id: 'festival',
    keywords: ['festival', 'krishnastami', 'janmashtami', 'celebration', 'devotees', 'worship', 'puja', 'crowd', 'lamp', 'music', 'bhajan'],
    mood: 'happy',
    response:
      'Every late summer during Krishna Janmashtami (Krishnastami), this entire square transforms into a sea of glowing oil lamps, marigold garlands, and devotional hymns! Thousands of pilgrims wait patiently from dawn past midnight to offer flowers and receive blessings at Krishna’s shrine.',
    followUps: ['Tell me the dream legend', 'Switch to night rain', 'Quiz me!'],
  },
  {
    id: 'earthquake',
    keywords: ['earthquake', '2015', 'damage', 'survive', 'survived', 'restore', 'restoration', 'unesco', 'heritage', 'preserve', 'preservation'],
    mood: 'talk',
    response:
      'Patan Durbar Square was inscribed as a UNESCO World Heritage Site in 1979. When the devastating 7.8-magnitude Gorkha earthquake struck in April 2015, several nearby brick temples collapsed—yet Krishna Mandir’s interlocking solid-stone masonry stayed standing! Careful conservation teams repaired minor hairline cracks so future generations—and digital experiences like HeritageLens—can treasure it forever.',
    followUps: ['Tell me about the architecture', 'Tell me a secret fun fact'],
  },
  {
    id: 'patan',
    keywords: ['patan', 'lalitpur', 'durbar', 'square', 'nepal', 'kathmandu', 'newar', 'surrounding', 'palace', 'city', 'valley'],
    mood: 'talk',
    response:
      'Patan—historically called Lalitpur, the “City of Fine Arts”—is one of the three ancient royal cities of the Kathmandu Valley. Its Durbar Square is an open-air museum of Malla palaces, sunken water spouts (hitis), gilded windows, and Newar metalwork and stone carving that still thrive in the surrounding courtyards today.',
    followUps: ['Tell me the history', 'Tell me about Patan pigeons', 'Guide me to next stop →'],
  },
  {
    id: 'pigeons',
    keywords: ['pigeon', 'pigeons', 'flock', 'wings', 'fly', 'bird', 'birds', 'who are you', 'your name', 'pari', 'about you', 'pet'],
    mood: 'happy',
    response:
      'Coo~ I’m Pari! Pigeons have been part of Patan Durbar Square’s heartbeat for generations—sunbathing on the warm paving stones, taking off in great swirling clouds whenever someone walks through, and roosting beneath the temple cornices. Unlike my shy wild cousins over there, I wear this golden temple bell so I can stay right beside you and share every story of the square!',
    followUps: ['Feed me some grains!', 'Tell me a secret fun fact', 'Guide me to next stop →'],
  },
  {
    id: 'help',
    keywords: ['help', 'what can you do', 'commands', 'controls', 'how to', 'guide', 'menu'],
    mood: 'happy',
    response:
      'I can be your personal Patan companion! Try:\n• Asking about Krishna Mandir’s history, 3 floors, carvings, dream legend, or 2015 earthquake\n• Saying “next stop” or “take me to the steps” so I fly ahead and guide you\n• Saying “switch to day / dawn / night / rain” to change the sky\n• Tapping “Feed 🌾” to toss me grains, or “Quiz me!” for a quick heritage trivia challenge!',
    followUps: ['Guide me to next stop →', 'Quiz me!', 'Switch to dawn sky'],
  },
];

const WEATHER_LABELS = {
  day: 'bright daytime sunshine over Patan',
  dawn: 'golden Himalayan dawn light',
  night: 'starry Patan night under the moon',
  'day-rain': 'a refreshing daytime monsoon shower',
  'dawn-rain': 'misty rain at sunrise',
  'night-rain': 'atmospheric night rain with distant thunder',
  realtime: 'live Patan weather pulled straight from Open-Meteo',
  none: 'minimal studio lighting',
};

export class GuideBrain {
  constructor() {
    this.factIndex = 0;
    this.quizActive = false;
    this.quizIndex = 0;
    this.quizScore = 0;
  }

  /** Build the narration message for a specific waypoint stop (0..4). */
  getWaypointStory(index) {
    const safeIdx = ((index % WAYPOINT_STORIES.length) + WAYPOINT_STORIES.length) % WAYPOINT_STORIES.length;
    const s = WAYPOINT_STORIES[safeIdx];
    return {
      text: `📍 ${s.title}\n${s.text}`,
      mood: 'talk',
      followUps: s.followUps,
      waypointIndex: safeIdx,
    };
  }

  /** Response when the user feeds Pari grains in 3D. */
  getFeedResponse() {
    const lines = [
      'Coo-coo! *peck peck* Delicious golden grains! Thank you, friend—nothing fuels a tour guide like a warm Patan snack.',
      '*happy wing flutter* Mmm, crunchy millet! You’ve officially earned a pigeon’s lifelong loyalty in Durbar Square.',
      'Ooh, treats! *peck peck peck* You know, locals have fed my ancestors on these very flagstones for centuries!',
    ];
    const line = lines[(Math.random() * lines.length) | 0];
    return {
      text: line,
      mood: 'eat',
      action: { type: 'feed' },
      followUps: ['Tell me a secret fun fact', 'Guide me to next stop →', 'Quiz me!'],
    };
  }

  /** Response when the user clicks/pets Pari directly in the 3D scene. */
  getPetResponse(ctx = {}) {
    const stop = WAYPOINT_STORIES[ctx.waypointIndex ?? 0];
    const lines = [
      `Coo~ Hey there! We’re near ${stop.name}. Want me to tell you the story of this spot, or fly ahead to the next viewpoint?`,
      'Prrr-coo! *flutters golden bell* Ask me anything about Krishna Mandir, toss me some grains, or say “Quiz me!”',
      'Coo! Careful, that tickles my iridescent neck feathers! Ready to explore more of Patan Durbar Square?',
    ];
    return {
      text: lines[(Math.random() * lines.length) | 0],
      mood: 'happy',
      followUps: ['Tell me about this spot', 'Guide me to next stop →', 'Quiz me!'],
    };
  }

  /** Start a fresh 3-question interactive trivia quiz. */
  startQuiz() {
    this.quizActive = true;
    this.quizIndex = 0;
    this.quizScore = 0;
    const q = QUIZ_QUESTIONS[0];
    return {
      text: `Let’s test your Patan explorer instincts! 🏛️\n\nQuestion 1/${QUIZ_QUESTIONS.length}: ${q.question}`,
      mood: 'happy',
      quizOptions: q.options,
      followUps: [],
    };
  }

  /** Handle a quiz answer chosen by index (0..2). */
  answerQuiz(optionIndex) {
    if (!this.quizActive) return this.startQuiz();
    const q = QUIZ_QUESTIONS[this.quizIndex];
    const correct = optionIndex === q.answerIndex;
    if (correct) this.quizScore++;

    const feedback = correct ? `✨ ${q.explanation}` : `🪶 ${q.wrongNote}`;
    this.quizIndex++;

    if (this.quizIndex < QUIZ_QUESTIONS.length) {
      const nextQ = QUIZ_QUESTIONS[this.quizIndex];
      return {
        text: `${feedback}\n\nQuestion ${this.quizIndex + 1}/${QUIZ_QUESTIONS.length}: ${nextQ.question}`,
        mood: correct ? 'happy' : 'talk',
        quizOptions: nextQ.options,
        followUps: [],
      };
    }

    this.quizActive = false;
    const score = this.quizScore;
    const badge =
      score === QUIZ_QUESTIONS.length
        ? '🏆 Perfect 3/3! I hereby crown you an Honorary Master Explorer of Patan!'
        : score >= 2
          ? `🌟 Great job (${score}/${QUIZ_QUESTIONS.length})! You’ve got sharp heritage instincts!`
          : `🪶 You scored ${score}/${QUIZ_QUESTIONS.length}—let’s tour a few more viewpoints together and try again!`;

    return {
      text: `${feedback}\n\n${badge}`,
      mood: score >= 2 ? 'happy' : 'talk',
      followUps: ['Guide me to next stop →', 'Tell me a secret fun fact', 'Play quiz again'],
    };
  }

  /**
   * Process any free-text user input and return Pari's reply + optional 3D
   * scene action (`{ type: 'goto' | 'nextStop' | 'weather' | 'moveMode' | 'feed' | 'come' }`).
   */
  reply(rawInput, ctx = {}) {
    const input = String(rawInput || '').trim();
    const q = input.toLowerCase();
    const currentStop = ctx.waypointIndex ?? 0;

    if (!q) {
      return this.getPetResponse(ctx);
    }

    // 1. Quiz trigger
    if (/\b(quiz|trivia|test me|play quiz|game)\b/.test(q)) {
      return this.startQuiz();
    }

    // 2. Feeding / Petting interactions
    if (/\b(feed|grain|grains|seed|seeds|snack|food|eat|hungry|crumb)\b/.test(q)) {
      return this.getFeedResponse();
    }
    if (/\b(stay here|stay put|stop following|don'?t follow|do not follow|wait here|leave me alone)\b/.test(q)) {
      return {
        text: 'Okay, I will stay right here while you explore freely. Tap "Call" or "Follow" anytime!',
        mood: 'happy',
        action: { type: 'follow', enabled: false },
        followUps: ['Come to me', 'Tell me about this spot'],
      };
    }
    if (/\b(follow me|stay close)\b/.test(q)) {
      return {
        text: 'On my wings! *swoosh* I will fly alongside you as you explore Patan!',
        mood: 'happy',
        action: { type: 'follow', enabled: true },
        followUps: ['Stay here', 'Tell me about this spot'],
      };
    }
    if (/\b(come here|come to me|fly here|over here)\b/.test(q)) {
      return {
        text: 'On my wings! *swoosh* Swooping right over to perch beside you!',
        mood: 'happy',
        action: { type: 'come' },
        followUps: ['Tell me about this spot', 'Guide me to next stop →'],
      };
    }

    // 2b. 15-second Patan full-day sky + diyo time-lapse
    if (/\b(full day|time ?lapse|day cycle|sunrise to night|whole day)\b/.test(q)) {
      return {
        text: 'Watch Patan Durbar Square glide through 24 hours in 15 seconds — sunrise, midday sun, evening oil lamps lighting up, and starry moonrise!',
        mood: 'happy',
        action: { type: 'timelapse', durationSec: 15 },
        followUps: ['How is the weather?', 'Tell me about this spot'],
      };
    }

    // 3. Weather / atmosphere commands
    const wantsWeatherChange = /\b(switch|change|make|set|turn|show)\b/.test(q);
    if (wantsWeatherChange || /^(day|dawn|night|rain|realtime|live weather|sunny|sunrise)$/.test(q)) {
      if (/\b(dawn|sunrise|morning)\b/.test(q)) {
        const mode = /\brain\b/.test(q) ? 'dawn-rain' : 'dawn';
        return {
          text: `Watch the Himalayan horizon blush! Switching the courtyard to ${WEATHER_LABELS[mode]}.`,
          mood: 'happy',
          action: { type: 'weather', mode },
          followUps: ['Switch to day', 'Switch to night rain', 'Guide me to next stop →'],
        };
      }
      if (/\b(night|moon|stars|evening)\b/.test(q)) {
        const mode = /\brain|storm\b/.test(q) ? 'night-rain' : 'night';
        return {
          text: `Coo~ Look up at the moonrise behind the temple! Switching to ${WEATHER_LABELS[mode]}.`,
          mood: 'happy',
          action: { type: 'weather', mode },
          followUps: ['Switch to dawn sky', 'Switch to day', 'Tell me the dream legend'],
        };
      }
      if (/\b(day|daytime|sun|sunny|clear)\b/.test(q)) {
        const mode = /\brain\b/.test(q) ? 'day-rain' : 'day';
        return {
          text: `Letting the warm Patan sunshine pour over the stone carvings! Switched to ${WEATHER_LABELS[mode]}.`,
          mood: 'happy',
          action: { type: 'weather', mode },
          followUps: ['Tell me about the stone carvings', 'Switch to dawn sky'],
        };
      }
      if (/\b(rain|raining|monsoon|storm)\b/.test(q)) {
        return {
          text: 'Bringing in a gentle Kathmandu Valley monsoon shower! Listen to the rain over the flagstones.',
          mood: 'happy',
          action: { type: 'weather', mode: 'night-rain' },
          followUps: ['Switch to day', 'Switch to dawn sky'],
        };
      }
      if (/\b(real|live)\b/.test(q)) {
        return {
          text: 'Checking the real-time skies over Patan right now via Open-Meteo!',
          mood: 'talk',
          action: { type: 'weather', mode: 'realtime' },
          followUps: ['How is the weather?', 'Guide me to next stop →'],
        };
      }
    }

    // 4. Navigation mode commands
    if (/\b(walk mode|free walk|let'?s walk|walking mode)\b/.test(q)) {
      return {
        text: 'Free-walk mode activated! Use WASD or the thumbstick to stroll around the plaza—I’ll trot and flutter right alongside you!',
        mood: 'happy',
        action: { type: 'moveMode', mode: 'walk' },
        followUps: ['Switch to waypoint mode', 'Tell me about this spot'],
      };
    }
    if (/\b(waypoint|teleport mode|guided mode)\b/.test(q)) {
      return {
        text: 'Switched back to Viewpoint mode! Tap any glowing ring on the ground or ask me to fly to the next stop.',
        mood: 'happy',
        action: { type: 'moveMode', mode: 'waypoint' },
        followUps: ['Guide me to next stop →'],
      };
    }

    // 5. Guided waypoint navigation ("next stop", "take me to the steps", etc.)
    if (/\b(next stop|next viewpoint|next spot|guide me|lead me|start tour|tour me|fly ahead)\b/.test(q)) {
      const nextIdx = (currentStop + 1) % WAYPOINT_STORIES.length;
      const story = this.getWaypointStory(nextIdx);
      return {
        ...story,
        text: `Follow my wings to ${WAYPOINT_STORIES[nextIdx].name}! 🪽\n\n${story.text}`,
        action: { type: 'goto', index: nextIdx },
      };
    }
    if (/\b(front|approach|start|entrance)\b/.test(q) && /\b(go|fly|take|show|back|move|steps|stop)\b/.test(q)) {
      return { ...this.getWaypointStory(0), action: { type: 'goto', index: 0 } };
    }
    if (/\b(the steps|steps)\b/.test(q) && /\b(go|fly|take|show|move|to)\b/.test(q)) {
      return { ...this.getWaypointStory(1), action: { type: 'goto', index: 1 } };
    }
    if (/\b(north|north corner)\b/.test(q)) {
      return { ...this.getWaypointStory(2), action: { type: 'goto', index: 2 } };
    }
    if (/\b(east|east side)\b/.test(q)) {
      return { ...this.getWaypointStory(3), action: { type: 'goto', index: 3 } };
    }
    if (/\b(south|south corner)\b/.test(q)) {
      return { ...this.getWaypointStory(4), action: { type: 'goto', index: 4 } };
    }

    // 6. Current location / "tell me about this spot"
    if (/\b(where am i|this spot|here|current|around me|what am i looking at)\b/.test(q)) {
      return this.getWaypointStory(currentStop);
    }

    // 7. Current weather question
    if (/\b(weather|sky|rain|moon|sun|time of day|climate)\b/.test(q)) {
      const mode = ctx.weatherMode || 'night-rain';
      const desc = WEATHER_LABELS[mode] || mode;
      return {
        text: `Right now we’re experiencing ${desc}! You can ask me anytime to “switch to dawn”, “switch to day”, “night rain”, or “live weather” to see Krishna Mandir in a whole new mood.`,
        mood: 'talk',
        followUps: ['Switch to dawn sky', 'Show me a full day in Patan', 'Switch to live weather'],
      };
    }

    // 8. Secret / fun fact
    if (/\b(fact|secret|trivia|interesting|surprise|tell me something|cool)\b/.test(q)) {
      const fact = FUN_FACTS[this.factIndex % FUN_FACTS.length];
      this.factIndex++;
      return {
        text: fact,
        mood: 'happy',
        followUps: ['Another fun fact!', 'Quiz me!', 'Guide me to next stop →'],
      };
    }

    // 9. Greetings & pleasantries
    if (/^(hi|hello|hey|namaste|namaskar|greetings|yo|coo|good morning|good evening)\b/.test(q)) {
      return {
        text: 'Namaste and a joyful coo to you! 🪶 Ready to uncover the stone carvings, royal dreams, and sacred secrets of Krishna Mandir? Tap any topic below or let me fly you to the next stop!',
        mood: 'happy',
        followUps: ['Tell me the history', 'Guide me to next stop →', 'Quiz me!'],
      };
    }
    if (/\b(thank|thanks|awesome|cute|good bird|good boy|good girl|love you|nice)\b/.test(q)) {
      return {
        text: 'Coo-coo! *puffs iridescent chest feathers proudly* You’re making my golden bell jingle with pride! What shall we discover next?',
        mood: 'happy',
        followUps: ['Tell me a secret fun fact', 'Guide me to next stop →', 'Feed me some grains!'],
      };
    }

    // 10. Scored knowledge lookup across all heritage topics
    let bestEntry = null;
    let bestScore = 0;
    for (const entry of KNOWLEDGE_ENTRIES) {
      let score = 0;
      for (const kw of entry.keywords) {
        if (q.includes(kw)) {
          score += kw.includes(' ') ? 3 : 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestEntry = entry;
      }
    }

    if (bestEntry && bestScore > 0) {
      const useNe = ctx.lang === 'ne' && bestEntry.responseNe
      const hotspotId = bestEntry.id === 'carvings' && /ramayana|रामायण/.test(q)
        ? 'ramayana'
        : bestEntry.hotspot || null
      return {
        text: useNe ? bestEntry.responseNe : bestEntry.response,
        mood: bestEntry.mood,
        action: hotspotId ? { type: 'hotspot', id: hotspotId } : undefined,
        followUps: bestEntry.followUps,
      }
    }

    // 11. Graceful, charming fallback with helpful prompts
    const stopName = WAYPOINT_STORIES[currentStop]?.name || 'Patan Durbar Square';
    return {
      text: `Coo~ I tilted my head and thought hard about "${input}", though my pigeon memory is sharpest on Patan Durbar Square and Krishna Mandir! We’re currently near ${stopName}—ask me about its 1637 history, 3 sacred floors, Mahabharata & Ramayana carvings, the 21 pinnacles, or say “Quiz me!”`,
      mood: 'talk',
      followUps: ['Tell me the history', 'What is inside the 3 floors?', 'Tell me a secret fun fact'],
    };
  }
}
