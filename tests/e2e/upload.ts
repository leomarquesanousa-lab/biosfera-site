import { expect, type Page } from '@playwright/test';

export async function uploadImage(page: Page, label: string, name: string, buffer: Buffer) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: `${label} — clique ou arraste o arquivo`, exact: true }).click(),
  ]);
  const upload = page.waitForResponse(response => response.request().method() === 'POST'
    && /\/api\/(ads|editorial)\/upload$/.test(response.url()));
  await chooser.setFiles({ name, mimeType: 'image/png', buffer });
  expect((await upload).status()).toBe(201);
  await expect(page.getByRole('img', { name: 'Pré-visualização do arquivo enviado' })).toBeVisible();
}
