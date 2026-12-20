import { type ReactNode, useId } from 'react';
import { type Theme, useTheme } from '../theme/theme.tsx';

// Display-sized copies of the supplied logos.
const LOGOS: Record<Theme, string> = {
  light: '/brand/mavericks-logo-320.png',
  dark: '/brand/mavericks-logo-inverse-320.png',
};
const CHOICES = [
  ['light', 'Light'],
  ['dark', 'Dark'],
] as const;

function ThemeToggle() {
  const { theme, choose } = useTheme();
  const label = useId();
  return (
    <div className="theme" role="group" aria-labelledby={label}>
      <span id={label}>Theme</span>
      <span className="segments">
        {CHOICES.map(([value, name]) => (
          <button key={value} type="button" aria-pressed={theme === value} onClick={() => choose(value)}>
            {name}
          </button>
        ))}
      </span>
    </div>
  );
}

interface Props {
  /** Shown between the brand and the theme toggle. */
  children?: ReactNode;
  /** Shown after the theme toggle. */
  trailing?: ReactNode;
}

export function Masthead({ children, trailing }: Props) {
  const { theme } = useTheme();
  return (
    <header className="bar">
      <div className="brand">
        <img src={LOGOS[theme]} alt="Mavericks Rise & Shine, Hexaware" width={320} height={168} />
        <p className="product">Resume Management</p>
      </div>
      {children}
      <ThemeToggle />
      {trailing}
    </header>
  );
}
