# Working with your own data

[Open the playground](https://cognizonline.github.io/business-automations/) · [Back to the quick start](../README.md)

## Set up a private workspace

Choose **Use for my business**. If a challenge is open, select **Exit practice** first. Enter your name and pick a template. Use **General business** to start with an empty price list. Other templates suggest services and expense categories. You supply the prices. Add a logo, check your contact line and select your preferred language for drafts.

Open **Services, quote terms & follow-up timing** to change your defaults. The currency is South African rand. Check the VAT rate yourself. It starts at zero. Settings apply to new work. Saved quotes retain their figures and a lead register keeps its selected waiting period.

| Choice | What happens |
| --- | --- |
| **Save on this device** | The app keeps the profile in this browser. Reopen the same copy in the same browser profile and choose **Use for my business**. Anyone with access to that browser profile can open it. |
| **This session only** | Closing or refreshing clears the workspace. Choose **My business → Save on this device** on a private computer or download a backup before leaving. |
| **Try a demo** | Use a separate set of fictional records. Choose **Return to my business** to resume. Changes in the demo disappear on refresh. |

A browser profile is a local convenience. There is no team sync, sign-in or passcode. Keep your source files. Use only data you have permission to process.

## A first job from start to finish

Imagine a studio that edits video. Try this in a separate practice business before entering customer records.

1. Choose **Creative & digital services** and enter a fictional business name. For this example only, set VAT to 15%.
2. In **Rates & settings**, enter R600 per hour for video editing and R250 each for subtitles. Leave unused services blank. Choose **Save rates**.
3. Enter a customer. A client needs three hours of editing and two sets of subtitles. Choose **Select items & quantities**, enter 3 and 2, then choose **Generate quote**. You should get R2,300 before VAT, R345 VAT and R2,645 in total.
4. Check scope, expiry and terms. **Save quote** keeps the prices and terms. **Print / PDF** keeps the exact appearance. Reprints can use your current logo, so keep the original PDF.
5. Repeat with **Use my AI’s suggestions**. The copied prompt contains the job description, service names, units and codes. Remove identifying details first. Your assistant suggests quantities and the tool calculates the price. Choose **Review suggestions**, correct missing or uncertain work, then confirm before generating.

Use **New quote** between jobs. Add your own services or import a CSV with the headings `code,item,unit,price`. Keep codes unique. The special code `CALL` adds one call-out and `EMRG` adds a charge for an emergency. Use other codes for ordinary items.

## Invoices and leads

Choose **Add invoice** or **Add lead** for one record. Save or cancel the form before changing profiles. For a spreadsheet, choose **Import CSV → Blank CSV**. Copy the headings to a new sheet and try two rows first. Keep phone numbers and invoice references as text, use YYYY-MM-DD dates, and include any closed, disputed or restricted records. Import up to 5,000 records per register.

Choose the file or paste the headings and rows. **Add to my register** keeps existing rows. For a fresh full export, back up the workspace and choose **Replace my register**. Check counts, totals, duplicates and holds before acting. Keep related people together so contact preferences can be checked across matching records.

- **Invoices** use the current outstanding balance in rand. Reconcile part payments first. Check the bank, disputes, promised dates and past reminders before deciding whether to contact someone.
- **Leads** use the last contact date. Set **Days without contact** and check future appointments. A missing contact preference puts a lead on hold. Confirm permission before selecting **Permission confirmed**. Include opt-outs in every export.
- **Rewrite with my AI** copies a prompt with placeholders. Keep square brackets intact in the reply. Select **Apply to draft** and review the actual details added locally. Check the wording in English or Afrikaans before sending it yourself.
- **Updated CSV** keeps records and language. **Review list** keeps ready drafts. Save these before replacing records or changing their status. Mark a message only after actually contacting the person. The tools never send messages, take payments or connect to your accounts.

## WhatsApp enquiries

Paste a single enquiry, select **Build job card** and correct the extracted details. Check the questions and edit the reply. **Save job card** keeps a searchable copy, including the source message. Choose **New enquiry** for the next job. Export the cards to CSV when needed.

For an AI extraction, use **Import a card from AI**. Use the same anonymised wording here and in the chat. Copy the answer from the first `{` to the final `}`. The tool checks that extracted text is present in the message. Check that it belongs in the right field. Leave prices, bookings and availability open until verified.

## Receipts

Use a clear upright image or paste receipt text. Local text recognition uses an English model and the parser also recognises common Afrikaans labels. Check every figure, supplier, date and reference against the original. Leave VAT blank if the slip does not show it. A card payment line is not another expense.

**Check figures with my AI** lets you share only the amounts if you select that option. Add the expense once. Edit mistakes in the expense list. The month and search filters affect both the displayed totals and the CSV. Clear them for a full export. Keep the original receipt. Neither photos nor raw receipt text are in the workspace backup.

## Back up and restore

1. Save open forms. Choose **Download backup**. Confirm the JSON file is in Downloads. It contains your business details and records in readable form. Keep it in a private location. Never upload it to GitHub or paste it into an AI chat.
2. To move to another device, browser or offline copy, open the new copy, select **Use for my business → Restore backup** and choose the file. From an existing workspace use **My business → Switch business → Restore backup**. Give the restored copy a distinct name. The original stays separate.
3. Check a saved quote, register counts, held leads and expense totals. Keep the old copy until the checks pass. **Delete local profile** requires typing its name and affects only the selected local profile. Separate downloads remain on disk.

Clearing browser data or using private browsing can remove saved records. Work in one tab at a time. If a tab reports a newer save, download that tab’s backup before reopening the latest copy. Compare the two and transfer any missing work manually.

[Try the fictional invoice exercise](https://cognizonline.github.io/business-automations/challenge/) · [Check development and test instructions](development.md)
