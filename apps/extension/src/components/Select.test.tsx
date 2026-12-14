import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Select, type SelectOption } from './Select';

const OPTIONS: SelectOption<string>[] = [
  { value: '*', label: 'All' },
  { value: 'modern', label: 'Modern' },
  { value: 'pauper', label: 'Pauper' },
  { value: 'pioneer', label: 'Pioneer' },
  { value: 'legacy', label: 'Legacy' },
];

const Harness = ({ onChange = vi.fn(), ...props }: { onChange?: (v: string) => void; variant?: 'pill' }) => {
  const [value, setValue] = useState('*');
  return (
    <>
      <Select
        label="Format"
        value={value}
        options={OPTIONS}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
        {...props}
      />
      <button type="button">after</button>
    </>
  );
};

describe('<Select /> (select-only combobox)', () => {
  it('is labelled, opens on click and picks an option with the pointer', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const combobox = screen.getByRole('combobox', { name: 'Format' });
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Format')).toBe(combobox);
    await user.click(combobox);
    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('option', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('option', { name: 'Pauper' }));
    expect(onChange).toHaveBeenCalledWith('pauper');
    expect(combobox).toHaveTextContent('Pauper');
    expect(combobox).toHaveFocus(); // focus never leaves the combobox
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('follows the APG keyboard model: arrows, Home/End, Enter, Escape, Tab', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const combobox = screen.getByRole('combobox', { name: 'Format' });
    combobox.focus();
    await user.keyboard('{ArrowDown}');
    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(combobox.getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { name: 'Pauper' }).id,
    );
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('pauper');

    await user.keyboard('{End}');
    expect(combobox.getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { name: 'Legacy' }).id,
    );
    await user.keyboard('{Home}{ArrowUp}');
    expect(combobox.getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { name: 'All' }).id,
    );
    await user.keyboard('{Escape}');
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
    expect(onChange).toHaveBeenCalledTimes(1); // Escape changes nothing

    await user.keyboard(' {PageDown}{Tab}');
    expect(onChange).toHaveBeenLastCalledWith('legacy');
    expect(screen.getByRole('button', { name: 'after' })).toHaveFocus();
  });

  it('jumps by type-ahead, cycling through options that share a first letter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const combobox = screen.getByRole('combobox', { name: 'Format' });
    combobox.focus();
    await user.keyboard('p');
    const active = () => document.getElementById(combobox.getAttribute('aria-activedescendant') ?? '');
    expect(active()).toHaveTextContent('Pauper');
    await user.keyboard('p');
    expect(active()).toHaveTextContent('Pioneer');
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('pioneer');
  });

  it('closes when focus leaves, and a disabled combobox never opens', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Select label="Deck" value="a" options={[{ value: 'a', label: 'A' }]} onChange={vi.fn()} />,
    );
    const combobox = screen.getByRole('combobox', { name: 'Deck' });
    await user.click(combobox);
    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    await user.click(document.body);
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
    // Clicking the visible label focuses the control, like a native <label>.
    await user.click(screen.getByText('Deck'));
    expect(combobox).toHaveFocus();

    rerender(
      <Select label="Deck" value="a" options={[{ value: 'a', label: 'A' }]} onChange={vi.fn()} disabled />,
    );
    await user.click(combobox);
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
    expect(combobox).toHaveAttribute('aria-disabled', 'true');
    expect(combobox).toHaveAttribute('tabindex', '-1');
  });

  it('renders as a filter pill that reads "Label: value"', async () => {
    const user = userEvent.setup();
    render(<Harness variant="pill" />);
    const combobox = screen.getByRole('combobox', { name: 'Format' });
    expect(combobox).toHaveTextContent('Format: All');
    await user.click(combobox);
    await user.click(screen.getByRole('option', { name: 'Modern' }));
    expect(combobox).toHaveTextContent('Format: Modern');
  });

  it('follows its control when the page scrolls, and closes once the control leaves the viewport', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const combobox = screen.getByRole('combobox', { name: 'Format' });
    const rect = (top: number) =>
      vi.spyOn(combobox, 'getBoundingClientRect').mockReturnValue({
        top,
        bottom: top + 40,
        left: 20,
        right: 220,
        width: 200,
        height: 40,
        x: 20,
        y: top,
        toJSON: () => ({}),
      });
    rect(100);
    await user.click(combobox);
    rect(60);
    fireEvent.scroll(window);
    expect(screen.getByRole('listbox')).toHaveStyle({ top: '104px', left: '20px' }); // moved with it
    fireEvent.scroll(screen.getByRole('listbox')); // scrolling the list itself
    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    rect(-200);
    fireEvent.scroll(window);
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
  });
});
