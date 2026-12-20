/** The words of the step bar, which the page heading points to so they are read with it. */
export const STEPS_TEXT_ID = 'steps-text';

/** Where someone is in a short task. The bar repeats the words beside it. */
export function Steps({ current, total }: { current: number; total: number }) {
  return (
    <div className="steps">
      <div className="track" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <span key={index} className={index < current ? 'reached' : undefined} />
        ))}
      </div>
      <p id={STEPS_TEXT_ID} className="step">
        Step {current} of {total}
      </p>
    </div>
  );
}
