export function Status({ title, detail }: { title: string; detail: string }) {
  return (
    <section className="card" aria-live="polite">
      <h2>{title}</h2>
      <p className="intro">{detail}</p>
    </section>
  )
}
