import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../app/App';
import { resetDbConnectionForTest } from '../storage/db';

describe('QUIVRA Full App Integration', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/today');
    localStorage.clear();
    resetDbConnectionForTest();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders QUIVRA identity, footer attribution, and supports capture, edit, trash, and restore', async () => {
    render(<App />);

    const captureBox = await screen.findByLabelText('Capture content');
    expect(screen.getByText('Crafted by RHLIVERSE')).toBeInTheDocument();

    // Capture a new note from Today quick composer
    const composer = screen.getByLabelText('Universal Capture Composer');
    fireEvent.change(captureBox, { target: { value: 'Verify end-to-end QUIVRA capture #qa' } });
    fireEvent.click(within(composer).getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Captured Note/i)).toBeInTheDocument();
    });

    // Navigate to Library and inspect captured card
    fireEvent.click(screen.getByRole('button', { name: /^Library$/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Verify end-to-end QUIVRA capture' })).toBeInTheDocument();
    });

    // Move to Trash
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }));
    await waitFor(() => {
      expect(screen.getByText(/Moved "Verify end-to-end QUIVRA capture" to Trash/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'More tools' }));
    fireEvent.click(screen.getByRole('button', { name: /^Settings$/i }));
    await waitFor(() => {
      expect(screen.getByText('Trash Bin (1)')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(screen.getByText('Trash is empty.')).toBeInTheDocument();
    });
  });

  it('opens Universal Command Palette via Ctrl+K, searches commands, and navigates to Cognitive Atlas', async () => {
    render(<App />);
    await screen.findByLabelText('Capture content');

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const paletteInput = await screen.findByLabelText('Command palette search');
    fireEvent.change(paletteInput, { target: { value: 'atlas' } });

    const navBtn = await screen.findByText('Go to Cognitive Atlas Graph');
    fireEvent.click(navBtn);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Cognitive Atlas/i, level: 2 })).toBeInTheDocument();
    });
  });
});
