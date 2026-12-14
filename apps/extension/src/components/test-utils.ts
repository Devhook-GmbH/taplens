import { screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';

/** Picks an option of a combobox (`<Select />`) the way a pointer user does. */
export const pickOption = async (
  user: ReturnType<typeof userEvent.setup>,
  combobox: HTMLElement,
  option: string | RegExp,
) => {
  await user.click(combobox);
  await user.click(screen.getByRole('option', { name: option }));
};
