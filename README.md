# Cogniz Business Automation Playground

**[Open the playground](https://cognizonline.github.io/business-automations/) · [Try the invoice challenge](https://cognizonline.github.io/business-automations/challenge/) · [Save the tools offline](#save-the-tools-offline)**

Prepare a quote, check overdue invoices or turn a WhatsApp message into a job card. All five tools work in your browser with fictional examples. You can start on your phone without a GitHub account, coding experience or an AI subscription.

These are practice tools you run by hand. You enter or paste the details, the tool does the checking or the sums, and you decide what to send. Nothing runs on a schedule, and nothing is connected to your WhatsApp, email or bank. [Learn how to automate the same jobs](#build-the-workflow-behind-the-tool).

[![The Cogniz playground with five tool tabs, job details and a quote preview](docs/playground-preview.png)](https://cognizonline.github.io/business-automations/)

## Start here

**Five invoices add up to R18,700. Who actually needs a reminder today?**

1. [Open the invoice challenge](https://cognizonline.github.io/business-automations/challenge/). Compare **Register total** with **To follow up**. Look at the reason beside each invoice.
2. Cape Cycle Co has just paid. Tap **Find F102**, then **Payment just arrived**. What changed?
3. Choose **Next challenge** to try a WhatsApp enquiry, or **Exit practice** to work with your own data.

<details>
<summary>Check your answer</summary>

Only F102 needed a reminder. Of the R18,700 listed, R4,800 was already paid and R10,700 was held back because of a dispute, a promised payment or a reminder sent today. The remaining R3,200 belonged to Cape Cycle Co.

After the simulated payment, **To follow up** falls to **R0**. An automated reminder needs that last payment check too. The exercise sends no messages and moves no money.

</details>

If a link or download stalls inside TikTok, use its menu to open this page in Chrome or Safari. If you found a tool useful, **star this repository** on GitHub to find it again.

## Pick a tool

Tap the tool name to open it immediately. The ZIP files are optional desktop downloads.

| Open in your browser | What to try first | Offline pack |
| --- | --- | --- |
| [Quote generator](https://cognizonline.github.io/business-automations/#quote) | Change the job to **Bathroom renovation**. See why a site visit is needed before you can send a price. | [Quote ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-quote.zip) |
| [Invoice chaser](https://cognizonline.github.io/business-automations/#invoice) | Check who needs a reminder. Switch the draft between English and Afrikaans. | [Invoice ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-invoice.zip) |
| [WhatsApp assistant](https://cognizonline.github.io/business-automations/#enquiry) | Select **Example · Afrikaans**. Turn Johan’s message into a job card and see which question to ask next. | [WhatsApp ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-enquiry.zip) |
| [Receipt extractor](https://cognizonline.github.io/business-automations/#receipts) | Add the sample expense and load it again. Check that the tool catches the duplicate. | [Receipt ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-receipts.zip) |
| [Lost-lead finder](https://cognizonline.github.io/business-automations/#leads) | Change **Days without contact** from 3 to 7. Check which lead still needs a follow-up. | [Lead ZIP](https://cognizonline.github.io/business-automations/packs/cogniz-leads.zip) |

The businesses and customers in the examples are made up. The quote tool uses **Fixit Plumbing**, a plumber. If you take the Cogniz course you’ll practise with **Fixit Repairs**, an appliance repair shop. They’re two different made-up businesses.

## Get help from ChatGPT or Claude

The tools use local rules and templates. You can ask your own AI assistant to guide you or check an example.

1. In any tool, select **Use with my AI** → **Guide me step by step** → **Copy prompt**.
2. Paste the prompt into a new [ChatGPT](https://chatgpt.com/) or [Claude](https://claude.ai/new) chat. Send it and tell the assistant what you see on your screen.
3. To compare answers, choose **Check an example**, copy that prompt into a fresh chat, then select **Open practice copy**. Your work stays in the original tab.

For quotes and WhatsApp, copy the answer from the first `{` to the last `}`, including both braces. Choose **Go to answer box**, paste and select **Generate quote** or **Import for review**. If copying fails, choose **Compare without pasting**. For the other tools, compare the names and numbers directly.

<details>
<summary>Optional AI skills for recurring tasks</summary>

Each skill is a set of instructions for an assistant. You can read it here, paste it into a chat, or use the `SKILL.md` file in a compatible assistant. You do not need to install a skill to use the playground.

[Quotes](skills/quote/SKILL.md) · [Invoices](skills/invoice/SKILL.md) · [WhatsApp](skills/enquiry/SKILL.md) · [Receipts](skills/receipts/SKILL.md) · [Leads](skills/leads/SKILL.md)

</details>

## Save the tools offline

**All five in one file.** On a computer, [open the playground](https://cognizonline.github.io/business-automations/) and choose **Save offline** → **Download all five tools**. Double-click `cogniz-playground.html` in Downloads. The tools and receipt scanner work offline. A chat with your AI provider still needs a connection.

**Just one tool.** Download its ZIP from the table above. On Windows, right-click the ZIP and choose **Extract All** → **Extract**. On Mac, double-click the ZIP in Finder. Open `index.html` in the extracted folder. Start with `ASK-MY-AI.txt` if you want help.

**Downloaded the whole GitHub project?** Extract it, open the `dist` folder and double-click `index.html`. [START-HERE.txt](START-HERE.txt) has a setup prompt you can copy into your own chat.

## Before using real records

- **Save your results before refreshing or closing the tab.** Download the updated records and save any edited message drafts separately. Keep the original files.
- **Keep customer details private.** The tools process your entries in your browser. Your chat provider receives whatever you paste into a chat. The quote tool’s **Copy AI prompt** includes the job request and item descriptions. Remove identifying details first.
- **Review every result.** Check rates, VAT, payment status, contact permissions and receipt totals against the originals. The tools have no access to your bank, inbox, WhatsApp or customer database. You decide what to send.

[More guidance on working with your data](docs/guide.md) · [Developer setup and tests](docs/development.md)

## Build the workflow behind the tool

Watch the free Cogniz builds for the [invoice chaser](https://build.cogniz.online/?cogniz_courses=1&view=demo&demo=invoice-chaser&utm_source=github&utm_medium=referral&utm_campaign=business_automations) and [quote generator](https://build.cogniz.online/?cogniz_courses=1&view=demo&demo=quote-generator&utm_source=github&utm_medium=referral&utm_campaign=business_automations).

If you want these checks to run every day, [Automation Basics](https://build.cogniz.online/?cogniz_courses=1&view=course&course=automation-basics&utm_source=github&utm_medium=referral&utm_campaign=business_automations) teaches you to connect data in Make, schedule runs, test exceptions and keep a person in control of approvals. [Explore Cogniz courses and membership](https://build.cogniz.online/?utm_source=github&utm_medium=referral&utm_campaign=business_automations#price).

## Licence

The code is free to use, change and share under the [MIT licence](LICENSE). The [receipt scanner](assets/ocr/README.md), [font](dist/assets/dm-sans-license.txt) and [icons](dist/assets/lucide-license.txt) are made by others and keep their own licences. The Cogniz name and logo aren’t part of the licence, so please use your own name on your version.

Built by [Cogniz](https://build.cogniz.online/) in South Africa.
