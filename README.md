# Cogniz Business Automation Playground

**[Use for my business](https://cognizonline.github.io/business-automations/?business=1#quote) · [Explore all five tools](https://cognizonline.github.io/business-automations/) · [Try the invoice challenge](https://cognizonline.github.io/business-automations/challenge/) · [Save offline](#save-the-tools-offline)**

Prepare a branded quote, check overdue invoices, turn a WhatsApp enquiry into a job card, capture expenses or find leads due for a follow-up. All five tools are free and run in your browser. You can use your phone or computer without a GitHub account, coding experience or an AI subscription.

**Bring your own records** or [practise with fictional examples](https://cognizonline.github.io/business-automations/). You enter the details, check the result and decide what to send. The tools run when you use them. They don’t connect to your WhatsApp, email or bank. [Learn how to automate the same jobs](#build-the-workflow-behind-the-tool).

[![A fictional video studio using its own logo and rates to prepare a R2,645 quote in the business workspace](docs/business-quote.png)](https://cognizonline.github.io/business-automations/?business=1#quote)

## Try a one-minute challenge

**Five invoices add up to R18,700. Who actually needs a reminder today?**

1. [Open the invoice challenge](https://cognizonline.github.io/business-automations/challenge/). Compare **Register total** with **To follow up**. Look at the reason beside each invoice.
2. Cape Cycle Co has just paid. Tap **Find F102**, then **Payment just arrived**. What changed?
3. Choose **Next challenge** to try a WhatsApp enquiry, or choose **Exit practice** → **Use for my business** for a clean workspace.

<details>
<summary>Check your answer</summary>

Only F102 needed a reminder. Of the R18,700 listed, R4,800 was already paid and R10,700 was held back because of a dispute, a promised payment or a reminder sent today. The remaining R3,200 belonged to Cape Cycle Co.

After the simulated payment, **To follow up** falls to **R0**. An automated reminder needs that last payment check too. The exercise sends no messages and moves no money.

</details>

If a link or download stalls inside TikTok, use its menu to open this page in Chrome or Safari. If you found a tool useful, **star this repository** on GitHub to find it again.

## Set up your business

1. [Open the business setup](https://cognizonline.github.io/business-automations/?business=1#quote). Enter your trading name and choose from ten industry templates. Add a logo if you have one. Check **Services, quote terms & follow-up timing**. Prices start blank and VAT starts at 0%.
2. Choose **Save on this device** on a private computer or **This session only** on a shared one. Select **Create workspace**. Your five tabs now start empty, apart from suggested services and categories.
3. Start with one job. Enter your prices in **Rates & settings** and save them. Choose quantities, check the quote and use **Print / PDF**. For a spreadsheet, go to Invoices or Leads and select **Import CSV → Blank CSV** for the headings.
4. Choose **Download backup** to save your profile, rates and records from all five tools in one private file. To open a saved business later in the same browser, select **Use for my business** and choose its name. [See what gets saved and how to restore it](docs/guide.md).

**Connect my AI** gives you a prompt for the current tool, language and industry. Copy it into your own chat. The tools work without linking an account. For a customer draft, use **Rewrite with my AI** on an eligible invoice or lead. The app fills in the real details locally after you paste the reply back.

## Pick a tool

Open a tool to try an example, then select **Use for my business** to work with your own records. Each ZIP is an optional desktop download.

| Open in your browser | What you can do in your workspace | Offline pack |
| --- | --- | --- |
| [Quote generator](https://cognizonline.github.io/business-automations/#quote) | Set prices and terms, check AI-suggested quantities and save a branded PDF. | [Quote ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-quote.zip) |
| [Invoice chaser](https://cognizonline.github.io/business-automations/#invoice) | Enter or import invoices. Check overdue balances and review English or Afrikaans reminders. | [Invoice ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-invoice.zip) |
| [WhatsApp assistant](https://cognizonline.github.io/business-automations/#enquiry) | Paste an enquiry, correct the job card, save it and draft a reply. | [WhatsApp ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-enquiry.zip) |
| [Receipt extractor](https://cognizonline.github.io/business-automations/#receipts) | Read a photo or pasted text, verify the figures and export expenses by month. | [Receipt ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-receipts.zip) |
| [Lost-lead finder](https://cognizonline.github.io/business-automations/#leads) | Import leads, set your waiting period and check duplicates, opt-outs and contact permissions. | [Lead ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-leads.zip) |

The examples are fictional. The [quote demo](docs/playground.png) uses **Fixit Plumbing**. The course uses **Fixit Repairs**, an appliance repair shop. The studio pictured above is a [worked business example](docs/guide.md#a-first-job-from-start-to-finish) you can reproduce with your own rates.

## Practise with ChatGPT or Claude

The tools use local rules and templates. You can ask your own AI assistant to guide you or check an example.

1. If you are in a business workspace, select **Try a demo** first. Select **Connect my AI** → **Guide me step by step** → **Copy prompt**.
2. Paste the prompt into a new [ChatGPT](https://chatgpt.com/) or [Claude](https://claude.ai/new) chat. Send it and tell the assistant what you see on your screen.
3. To compare answers, choose **Check an example**, copy that prompt into a fresh chat, then select **Open practice copy**. Your work stays in the original tab.

For quotes and WhatsApp, copy the answer from the first `{` to the last `}`, including both braces. Choose **Go to answer box**, paste and select **Generate quote** or **Import for review**. If copying fails, choose **Compare without pasting**. For the other tools, compare the names and numbers directly.

<details>
<summary>Optional AI skills for recurring tasks</summary>

Each skill is a set of instructions for an assistant. You can read it here, paste it into a chat, or use the `SKILL.md` file in a compatible assistant. You do not need to install a skill to use the playground.

[Quotes](skills/quote/SKILL.md) · [Invoices](skills/invoice/SKILL.md) · [WhatsApp](skills/enquiry/SKILL.md) · [Receipts](skills/receipts/SKILL.md) · [Leads](skills/leads/SKILL.md)

</details>

## Save the tools offline

**All five in one file.** On a computer, [open the playground](https://cognizonline.github.io/business-automations/) and choose **Save offline** → **Download all five tools**. Inside a business workspace, use **Tool packs** → **Download all five tools**. Double-click `cogniz-playground.html` in Downloads. The tools and receipt scanner work offline. To transfer existing records, use **Download backup** in the original workspace and **Restore backup** in the other copy. Your AI chat still needs a connection.

**Just one tool.** Download its ZIP from the table above. On Windows, right-click the ZIP and choose **Extract All** → **Extract**. On Mac, double-click the ZIP in Finder. Open `index.html` in the extracted folder. Start with `ASK-MY-AI.txt` if you want help.

**Downloaded the whole GitHub project?** Extract it, open the `dist` folder and double-click `index.html`. [START-HERE.txt](START-HERE.txt) has a setup prompt you can copy into your own chat.

## Before using real records

- **Keep a private backup.** Demo and session-only work disappears on refresh. Local profiles are stored in this browser. Anyone using the same browser profile can open them. Backup JSON files are readable. Keep them away from public folders, GitHub and AI chats. Retain original source files and issued PDFs.
- **Keep customer details private.** The tools process your entries in your browser. Your chat provider receives whatever you paste into a chat. The quote tool’s **Copy AI prompt** includes the job request and item descriptions. Remove identifying details first.
- **Review every result.** Check rates, VAT, payment status, contact permissions and receipt totals against the originals. The tools have no access to your bank, inbox, WhatsApp or customer database. You decide what to send.

[More guidance on working with your data](docs/guide.md) · [Developer setup and tests](docs/development.md)

## Build the workflow behind the tool

Watch the free Cogniz builds for the [invoice chaser](https://build.cogniz.online/?cogniz_courses=1&view=demo&demo=invoice-chaser&utm_source=github&utm_medium=referral&utm_campaign=business_automations) and [quote generator](https://build.cogniz.online/?cogniz_courses=1&view=demo&demo=quote-generator&utm_source=github&utm_medium=referral&utm_campaign=business_automations).

If you want these checks to run every day, [Automation Basics](https://build.cogniz.online/?cogniz_courses=1&view=course&course=automation-basics&utm_source=github&utm_medium=referral&utm_campaign=business_automations) teaches you to connect data in Make, schedule runs, test exceptions and keep a person in control of approvals. [Explore Cogniz courses and membership](https://build.cogniz.online/?utm_source=github&utm_medium=referral&utm_campaign=business_automations#price).

## Licence

The code is free to use, change and share under the [MIT licence](LICENSE). The [receipt scanner](assets/ocr/README.md), [font](dist/assets/dm-sans-license.txt) and [icons](dist/assets/lucide-license.txt) are made by others and keep their own licences. The Cogniz name and logo aren’t part of the licence, so please use your own name on your version.

Built by [Cogniz](https://build.cogniz.online/) in South Africa.
