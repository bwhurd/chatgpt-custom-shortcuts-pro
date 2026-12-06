export async function closeCdpBrowser(browser, { keepBrowserOpen = true } = {}) {
  if (!browser) return;
  if (keepBrowserOpen) {
    const connection = browser._connection;
    if (typeof connection?.close !== 'function') {
      throw new Error('Cannot safely disconnect from the attached Chrome CDP connection.');
    }
    // Browser.close sends CDP Browser.close on connectOverCDP; close only its Playwright transport.
    await connection.close();
    return;
  }
  await browser.close();
}
