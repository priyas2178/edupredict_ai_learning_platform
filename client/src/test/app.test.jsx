import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, beforeEach } from 'vitest';
import { ThemeProvider, useTheme } from '../theme/ThemeContext';
import { AuthProvider } from '../hooks/AuthContext';
import { AuthPage } from '../pages/AuthPage';
import { DEPARTMENTS, YEARS } from '../data/departments';
import {
  ConfirmModal,
  PredictionGauge,
  StatusBadge,
  SyntheticNotice,
} from '../components/ui/Primitives';

function ThemeToggleHarness() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button type="button" onClick={toggleTheme}>
      mode:{theme}
    </button>
  );
}

describe('SPPRS UI primitives & SRS UI/accessibility checks', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('TC-33: toggles dark/light theme and persists choice in localStorage', () => {
    render(
      <ThemeProvider>
        <ThemeToggleHarness />
      </ThemeProvider>
    );
    const btn = screen.getByRole('button', { name: /mode:light/i });
    fireEvent.click(btn);
    expect(screen.getByRole('button', { name: /mode:dark/i })).toBeInTheDocument();
    expect(localStorage.getItem('spprs_theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('UI-04: StatusBadge communicates state with icon and text', () => {
    render(<StatusBadge status="At Risk" />);
    expect(screen.getByText(/Needs Support \(At Risk\)/i)).toBeInTheDocument();
    const svg = document.querySelector('svg');
    expect(svg).toBeTruthy();
  });

  it('ML-14: SyntheticNotice discloses synthetic development data', () => {
    render(<SyntheticNotice dataSource="synthetic" />);
    expect(screen.getByText(/synthetic development data/i)).toBeInTheDocument();
  });

  it('PredictionGauge exposes accessible aria-label and range text', () => {
    render(<PredictionGauge value={78} lower={72} upper={84} />);
    expect(screen.getByRole('img', { name: /Predicted marks 78 out of 100/i })).toBeInTheDocument();
    expect(screen.getByText(/72–84 marks/i)).toBeInTheDocument();
  });

  it('UI-06: ConfirmModal renders and triggers confirm/cancel actions', () => {
    let confirmed = false;
    let cancelled = false;
    render(
      <ConfirmModal
        open
        title="Activate Model v1.1?"
        message="This will replace v1.0."
        confirmLabel="Confirm"
        onConfirm={() => {
          confirmed = true;
        }}
        onCancel={() => {
          cancelled = true;
        }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(confirmed).toBe(true);
    expect(cancelled).toBe(true);
  });

  it('Student Registration renders all 14 departments and 4 year options per department', () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/register']}>
            <AuthPage initialMode="register" />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );

    const deptSelect = screen.getByLabelText(/Department/i);
    const classSelect = screen.getByLabelText(/Class \/ Year/i);

    expect(DEPARTMENTS.length).toBe(14);
    expect(deptSelect.querySelectorAll('option').length).toBe(14);
    for (const dept of DEPARTMENTS) {
      expect(screen.getByRole('option', { name: dept.label })).toBeInTheDocument();
    }

    // Switch through departments and confirm all 4 years exist for each
    for (const dept of DEPARTMENTS) {
      fireEvent.change(deptSelect, { target: { value: dept.code } });
      expect(deptSelect.value).toBe(dept.code);
      const yearOptions = Array.from(classSelect.querySelectorAll('option')).map((o) => o.value);
      expect(yearOptions).toEqual(YEARS);
    }

    // Select a non-default department & year
    fireEvent.change(deptSelect, { target: { value: 'AIML' } });
    fireEvent.change(classSelect, { target: { value: '3rd Year' } });
    expect(deptSelect.value).toBe('AIML');
    expect(classSelect.value).toBe('3rd Year');
  });
});
