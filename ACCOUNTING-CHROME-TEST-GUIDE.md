# MARISA KARINDERIA POS — Chrome Accounting Test Guide

**Important:** Test only on `http://localhost:8000` or a separate staging URL. Do not use the live POS domain for test sales, refunds, or customer records.

## 1. Open a separate test copy

1. Extract this ZIP into a new folder.
2. Open that folder — the one containing `index.html`, `js`, and `css`.
3. Click the File Explorer address bar, type `powershell`, then press Enter.
4. In PowerShell, run:

   ```powershell
   py -m http.server 8000
   ```

   If `py` is not recognized, try `python -m http.server 8000`.
5. Open a Chrome **Incognito** window and visit `http://localhost:8000`.
6. Confirm the address bar says `localhost`, not the live website.

The localhost app has its own browser database, separate from the live website. Keep the PowerShell window open while testing. Press `Ctrl+C` in PowerShell when finished.

## 2. Basic Cash and QR checks

1. In **Products**, create a temporary test item named `TEST ITEM` priced at **₱500**. It is okay to leave its cost blank for this tender test.
2. In **Benta**, sell one TEST ITEM and complete the sale using Cash. Confirm the receipt and report show Cash.
3. Sell one TEST ITEM using QR/Online. Confirm the receipt and report show QR/Online.
4. Open **Ulat → Buong Kita at Benta** and check the Cash and Online figures. The two tender amounts should match the two test sales.

## 3. Mixed Cash + QR collection and refund check

This verifies the accounting trail across an initial payment, a later utang collection, and a refund.

1. Sell **two** TEST ITEM units (total **₱1,000**).
2. Enter a customer name and initially receive **₱400 Cash**, leaving **₱600 utang**.
3. Open the customer's utang and receive the remaining **₱600 using QR/Online**.
4. Return **one** TEST ITEM unit worth **₱500**. Confirm the return/refund.
5. Open the same date range in **Ulat → Buong Kita at Benta**.

Expected result for this test sale:

| Item | Expected |
|---|---:|
| Original sale | ₱1,000 |
| Initial Cash received | ₱400 |
| Later QR received | ₱600 |
| Refund | ₱500 |
| Cash refunded | ₱200 |
| QR refunded | ₱300 |
| Net Cash | ₱200 |
| Net QR | ₱300 |
| Net received from this sale | ₱500 |

The tender split must reconcile: **Net Cash + Net QR + Net Unclassified = total net money received**. No amount should be counted twice.

## 4. CSV export checks

Download each available report and open it in Excel or Google Sheets:

- **Sales CSV:** 23 columns. It is a per-sale lifecycle view; tender columns include the sale's later collections and refunds, even when those events happened on a different date.
- **Refunds CSV:** 12 columns. It lists each refund/void on the date the event happened.
- **Payments CSV:** 6 columns. It lists each later utang collection and its Payment Method.

For the mixed-payment test, the Sales CSV should show Cash collected ₱400, QR collected ₱600, Cash refunded ₱200, QR refunded ₱300, Net Cash ₱200, and Net QR ₱300. The Refunds CSV should show one ₱500 refund split ₱200 Cash and ₱300 QR. The Payments CSV should show the ₱600 collection as QR/Online.

Amounts in the CSV are pesos with two decimal places. Check that every row has the same number of columns as its header.

## 5. Print checks

1. Open a test sale and use its **Print Receipt** action. Check the receipt number, items, total, and payment label.
2. Use **Print Summary** in Ulat. Check that Cash, Online/QR, and Unclassified (when non-zero) are shown separately.
3. Open a customer's utang statement and check that each later collection displays its Cash, Online/QR, or Unclassified/Legacy method.
4. Cancel the print dialog after checking; no paper is required for this test.

## 6. Legacy / unknown payment method

Old records that do not contain a reliable payment method must appear as **Unclassified / Legacy**. They must not be silently labelled Cash or QR. A legacy refund can be assigned to Cash or QR only when the sale’s entire saved payment history is unambiguously one known tender. If it contains mixed or missing methods, the refund stays Unclassified. Automated checks cover these rules and malformed refund splits; the real browser check above covers current Cash/QR transactions.

## 7. Finish safely

- Do not copy test records into the live database.
- When finished, close the Incognito window. The localhost test data is separate from production.
- If you need to repeat from a clean test database, clear site data for `localhost` in Chrome DevTools → Application → Storage → Clear site data.
