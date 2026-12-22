export function RichText({
  text
}: {
  text: string;
}) {
  return <div class="rich-text">{text.split(/\n\s*\n/).map((paragraph, i) => <p key={i}>{paragraph.split(/(\*\*[^*]+\*\*)/g).map((part, j) => part.startsWith('**') && part.endsWith('**') ? <strong key={j}>{part.slice(2, -2)}</strong> : part)}</p>)}</div>;
}
