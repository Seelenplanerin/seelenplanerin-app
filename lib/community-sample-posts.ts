type Post = { id: string; titel: string; text: string; von: string; istLara: boolean };
// Exact legacy fixtures only. A real post by the same author or with a similar title is NOT a fixture.
const samples: Record<string, Omit<Post, "id">> = {
  "default-1": { titel: "Willkommen in unserem Seelenraum", von: "Die Seelenplanerin", istLara: true,
    text: "Ich bin so froh, dass du hier bist. Dieser Raum gehört uns – ein sicherer Ort für alle Frauen, die ihren spirituellen Weg gehen. Hier teilen wir Erfahrungen, unterstützen uns gegenseitig und wachsen gemeinsam." },
  "default-2": { titel: "Nächster Community-Call", von: "Die Seelenplanerin", istLara: true,
    text: "Unser monatlicher Community-Call findet bald statt! Ich freue mich so sehr auf euch. Wir sprechen über die aktuelle Mondenergie, eure Fragen und ich führe euch durch eine kurze Meditation. Alle Inner-Circle-Mitglieder sind dabei." },
  "default-3": { titel: "Meine Erfahrung mit dem Neumond-Ritual", von: "Sarah M.", istLara: false,
    text: "Ich habe gestern das Neumond-Ritual gemacht und es war so kraftvoll. Ich habe drei Intentionen gesetzt und konnte wirklich spüren wie die Energie sich verändert hat. Danke für diese wunderschöne Anleitung!" },
  "default-4": { titel: "Frage zu Heilsteinen", von: "Julia K.", istLara: false,
    text: "Welchen Heilstein empfehlt ihr für mehr Schutz im Alltag? Ich trage gerade Rosenquarz aber spüre dass ich etwas Stärkeres brauche." },
};
export function isLegacySamplePost(post: Post): boolean {
  const sample = samples[post.id];
  return !!sample && post.titel === sample.titel && post.text === sample.text && post.von === sample.von && post.istLara === sample.istLara;
}
/** Read/merge only: never seed or rewrite storage as a side effect of rendering. */
export function visibleCommunityPosts<T extends Post>(posts: readonly T[]): T[] {
  return posts.filter(post => !isLegacySamplePost(post));
}
