import 'server-only'
import { embed, generateText, Output } from 'ai'

// Model IDs checked against https://ai-gateway.vercel.sh/v1/models.
// EMBED_MODEL's size (1536) must match the vector(1536) columns in the migration.
const EMBED_MODEL = 'openai/text-embedding-3-small'
const TEXT_MODEL = 'anthropic/claude-haiku-5.5'

/** AI is optional: without gateway credentials the app falls back to keyword search. */
// Off unless AI_ENABLED=1: the AI Gateway refuses calls until the Vercel team has a card on file,
// and a failing call would slow every search. Turn it on once billing is set up.
export const aiEnabled = () => process.env.AI_ENABLED === '1'

/** Embedding as a pgvector literal, or null when AI is off or fails. Only post text is sent. */
export async function embedText(text: string): Promise<string | null> {
  if (!aiEnabled() || !text.trim()) return null
  try {
    const { embedding } = await embed({ model: EMBED_MODEL, value: text.slice(0, 4000) })
    return JSON.stringify(embedding)
  } catch (e) {
    console.error('embed failed', e)
    return null
  }
}

/** Picks the best category slug for a request, or null. */
export async function suggestCategory(text: string, categories: { slug: string; name: string }[]) {
  if (!aiEnabled() || text.trim().length < 4) return null
  try {
    const { output } = await generateText({
      model: TEXT_MODEL,
      output: Output.choice({ options: categories.map((c) => c.slug) }),
      instructions:
        'You sort requests posted by employees on an internal directory of colleagues’ businesses in India. ' +
        'Pick the single best category. Categories: ' +
        categories.map((c) => `${c.slug} = ${c.name}`).join('; '),
      prompt: text.slice(0, 1000),
    })
    return output
  } catch (e) {
    console.error('suggestCategory failed', e)
    return null
  }
}

/** Drafts a short listing description from a few words. */
export async function draftDescription(input: { title: string; kind: string; category: string; notes: string }) {
  if (!aiEnabled()) return null
  try {
    const { text } = await generateText({
      model: TEXT_MODEL,
      maxOutputTokens: 300,
      instructions:
        'Write a listing description for an internal directory where employees list businesses that they or their family run, ' +
        'or things they know about, so colleagues can find them. Plain, friendly, factual. 2–4 short sentences, under 400 characters. ' +
        'Say what is offered and for whom. Use only facts given; never invent prices, addresses, years or phone numbers. ' +
        'No emojis, no hashtags, no marketing superlatives. Reply with the description only, in the same language as the notes.',
      prompt: `Title: ${input.title}\nType: ${input.kind}\nCategory: ${input.category}\nNotes: ${input.notes}`.slice(0, 1500),
    })
    return text.trim()
  } catch (e) {
    console.error('draftDescription failed', e)
    return null
  }
}
