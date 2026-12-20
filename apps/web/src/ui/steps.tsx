/** Where someone is in a short task. The bar repeats the words beside it. */
export function Steps({ current, total }: { current: number; total: number }) {
  return (
    <div className="steps">
      <div className="track" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <span key={index} className={index < current ? 'reached' : undefined} />
        ))}
      </div>
      <p className="step">
        Step {current} of {total}
      </p>
    </div>
  );
}
