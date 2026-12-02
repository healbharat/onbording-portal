import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/context/AuthContext';
import { LoginPage } from '../src/pages/auth/LoginPage';

vi.mock('firebase/auth', async () => {
  const actual = await vi.importActual<typeof import('firebase/auth')>('firebase/auth');
  return {
    ...actual,
    getAuth: () => ({ currentUser: null }),
    onIdTokenChanged: (_auth: unknown, cb: (u: null) => void) => {
      cb(null);
      return () => {};
    },
  };
});

function renderWithProviders(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe('Heal Bharat WorkDesk UI', () => {
  it('renders Student login page with exact branding and no public Sign Up button', () => {
    renderWithProviders(<LoginPage mode="STUDENT" />);
    expect(screen.getByText('Welcome to Heal Bharat WorkDesk')).toBeInTheDocument();
    expect(
      screen.getByText(/Sign in using the credentials provided by your company administrator/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /sign up/i })).not.toBeInTheDocument();
  });

  it('renders Admin login page with Administrator Workspace heading and no Sign Up button', () => {
    renderWithProviders(<LoginPage mode="ADMIN" />);
    expect(screen.getByText('Administrator Workspace')).toBeInTheDocument();
    expect(
      screen.getByText(/Securely manage candidate accounts, profiles and onboarding operations/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign up/i })).not.toBeInTheDocument();
  });
});
