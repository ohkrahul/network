import { me } from '@/lib/session'

// HR signs off this wording (and the consent text) before launch.
const RULES = {
  en: {
    title: 'House rules',
    items: [
      'Listing is voluntary. You decide what you share, and you can hide or delete it any time.',
      "Only list someone else's business (family or a contact) after they have agreed to it.",
      "TSBI doesn't vouch for any business listed here. Deals are between individuals.",
      'This is for personal needs. Anything TSBI buys goes through normal procurement.',
      'No pressure and no hard selling. A "no thanks" is a fine answer.',
      'Keep public answers useful and respectful. Problems with a person go to the concierge through Report, not into public posts.',
      'Chats are private to the two people in them. Admins see only whether a connection led anywhere, never the messages.',
      'Deal values are rough and self-reported. Others only ever see totals.',
      'Smart search and "Write it for me" send the text of posts to an AI service. Names, emails and phone numbers are never sent.',
    ],
  },
  hi: {
    title: 'नियम',
    items: [
      'लिस्ट करना आपकी मर्ज़ी है। आप तय करते हैं क्या साझा करना है, और कभी भी छिपा या हटा सकते हैं।',
      'किसी और का व्यवसाय (परिवार या संपर्क) तभी लिस्ट करें जब उन्होंने सहमति दी हो।',
      'TSBI यहाँ लिस्ट किसी भी व्यवसाय की गारंटी नहीं देता। सौदे लोगों के बीच आपस में होते हैं।',
      'यह निजी ज़रूरतों के लिए है। TSBI की कोई भी ख़रीद सामान्य प्रक्रिया से होगी।',
      'कोई दबाव नहीं, कोई ज़बरदस्ती बिक्री नहीं। "नहीं, धन्यवाद" भी ठीक जवाब है।',
      'सार्वजनिक जवाब उपयोगी और सम्मानजनक रखें। किसी व्यक्ति से समस्या हो तो "समस्या बताएँ" से कंसीयर्ज को बताएँ, सार्वजनिक पोस्ट में नहीं।',
      'चैट सिर्फ़ उन दो लोगों के लिए निजी हैं। एडमिन सिर्फ़ यह देखते हैं कि संपर्क से कुछ हुआ या नहीं, संदेश कभी नहीं।',
      'डील की राशि अनुमानित और खुद बताई गई होती है। दूसरों को सिर्फ़ कुल जोड़ दिखता है।',
      'स्मार्ट खोज और "मेरे लिए लिखें" पोस्ट का टेक्स्ट एक AI सेवा को भेजते हैं। नाम, ईमेल और फ़ोन नंबर कभी नहीं भेजे जाते।',
    ],
  },
}

export default async function RulesPage() {
  const { lang } = await me()
  const r = RULES[lang]
  return (
    <article className="mx-auto max-w-2xl">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{r.title}</h1>
      <ol className="mt-6 list-decimal space-y-4 pl-6 text-lg leading-relaxed marker:font-semibold marker:text-primary">
        {r.items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
    </article>
  )
}
