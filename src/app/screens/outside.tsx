import { Outlet } from 'react-router';
import { brand } from '../../shared/brand.ts';
import { KeyShape, TagMark } from '../../ui/icons.tsx';

/** Signing in, joining and setting up. The board is already there; the keys come next. */
export function Outside() {
  return (
    <div className="outside">
      <a className="skip" href="#main">Skip to the main content</a>
      <header className="outside-board">
        <a className="side-brand" href="/"><TagMark />{brand.name}</a>
        <div className="outside-rack">
          <div className="slot" data-state="held">
            <span className="hook"><KeyShape cut={0} className="key-outline" /><KeyShape cut={0} className="key" /></span>
            <div className="tag"><p className="tag-label">We’ll never ask for a password</p><p>You don’t have one here, so there isn’t one to steal. Don’t type one from anywhere else, either.</p></div>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}><Outlet /></main>
    </div>
  );
}
