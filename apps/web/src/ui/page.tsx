import { type ReactNode, useEffect, useRef } from 'react';

const PRODUCT = 'Mavericks Resume Management';

interface Props {
  title: string;
  /** Shown over the heading. */
  above?: ReactNode;
  /** Id of text that goes with the heading when it takes focus, such as "Step 2 of 2". */
  describedBy?: string;
  /** Room for a form beside a summary, instead of the single narrow column. */
  wide?: boolean;
  children: ReactNode;
}

/** Moving focus to the heading tells keyboard and screen-reader users that the screen changed. */
export function Page({ title, above, describedBy, wide = false, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${title} · ${PRODUCT}`;
    heading.current?.focus();
  }, [title]);

  return (
    <main id="main" className={wide ? 'page wide' : 'page'} tabIndex={-1}>
      {above}
      <h1 ref={heading} tabIndex={-1} aria-describedby={describedBy}>
        {title}
      </h1>
      {children}
    </main>
  );
}
