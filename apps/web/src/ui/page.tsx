import { type ReactNode, useEffect, useRef } from 'react';

const PRODUCT = 'Mavericks Resume Management';

interface Props {
  title: string;
  wide?: boolean;
  children: ReactNode;
}

/** Moving focus to the heading tells keyboard and screen-reader users that the screen changed. */
export function Page({ title, wide = false, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${title} · ${PRODUCT}`;
    heading.current?.focus();
  }, [title]);

  return (
    <main id="main" className={wide ? 'page page-wide' : 'page'}>
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {children}
    </main>
  );
}
