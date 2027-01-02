import { expect, type Locator } from '@playwright/test'

/** Открываем поле, затем выбираем пункт в его списке в слое над окном. */
export async function chooseOption(
  field: Locator,
  choice: string | { label: string } | { index: number }
) {
  await field.click()
  await expect(field).toHaveAttribute('aria-expanded', 'true')
  const id = await field.getAttribute('aria-controls')
  const list = field.page().locator(`[role="listbox"][id="${id}"]`)
  if (typeof choice === 'string')
    await list.locator(`[role="option"][data-value="${choice}"]`).click()
  else if ('label' in choice)
    await list.getByRole('option', { name: choice.label, exact: true }).click()
  else await list.getByRole('option').nth(choice.index).click()
  await expect(list).toBeHidden()
}
