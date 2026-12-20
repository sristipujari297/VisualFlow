import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import './AccountDropdown.css';

function ChevronDownIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AccountDropdown() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const rawFullName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    user?.email?.split('@')[0] ||
    'User';
  const fullName = rawFullName.trim() || 'User';
  const email = user?.email ?? '';
  const avatarUrl =
    (user?.user_metadata?.avatar_url as string | undefined) ||
    (user?.user_metadata?.picture as string | undefined) ||
    '';
  const showAvatarImage = Boolean(avatarUrl) && !avatarError;
  const initials = getInitials(fullName);

  useEffect(() => {
    setAvatarError(false);
  }, [avatarUrl]);

  useEffect(() => {
    if (!menuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setSignOutError(null);
    setIsSigningOut(true);
    try {
      await signOut();
      setMenuOpen(false);
      navigate('/', { replace: true });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to sign out right now. Please try again.';
      setSignOutError(message);
      setIsSigningOut(false);
    }
  };

  return (
    <div className="vf-account-menu" ref={menuRef}>
      <button
        className="vf-account-trigger"
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
      >
        {showAvatarImage ? (
          <img
            className="vf-account-avatar-img"
            src={avatarUrl}
            alt=""
            onError={() => setAvatarError(true)}
          />
        ) : (
          <span
            className="vf-account-avatar-initials"
            aria-hidden="true"
          >
            {initials}
          </span>
        )}
        <span className="vf-account-name">{fullName}</span>
        <span className="vf-account-chevron" aria-hidden="true">
          <ChevronDownIcon />
        </span>
      </button>

      {menuOpen && (
        <div
          className="vf-account-dropdown"
          role="menu"
          aria-label="Account menu"
        >
          <div className="vf-account-dropdown__header">
            <p className="vf-account-dropdown__name">{fullName}</p>
            {email && (
              <p className="vf-account-dropdown__email">{email}</p>
            )}
          </div>

          <div className="vf-account-dropdown__divider" role="separator" />

          {signOutError && (
            <p className="vf-account-dropdown__error" role="alert">
              {signOutError}
            </p>
          )}

          <button
            type="button"
            role="menuitem"
            className="vf-account-dropdown__signout"
            onClick={handleSignOut}
            disabled={isSigningOut}
          >
            <LogOut size={15} strokeWidth={1.8} aria-hidden="true" />
            <span>{isSigningOut ? 'Signing out...' : 'Sign out'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default AccountDropdown;
