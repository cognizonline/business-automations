export const catalog = {
  quote: {
    task: "Would you quote for moving a basin? Open “Try an example” and select Bathroom renovation. Check which costs the rate card can cover.",
    lesson:
      "Only the call-out has a known price. A site visit protects you from committing to an incomplete estimate.",
    name: "Quote generator",
    short: "Quotes",
    icon: "file-text",
    unit: "quotes",
    goal: "Turn a job request into a priced quote you can print or save.",
    try: "Try the burst geyser example. Switch off the emergency call-out and generate it again. Check how the total changes.",
    next: "Connect your rate card to Make",
    learn:
      "See how a quote gets its prices from a rate card. Practise mapping fields in Make, testing the result and keeping a person in charge of approval.",
    course: "automation-basics",
    demo: "quote-generator",
    link: "Watch the free quote build",
    check:
      "The initial quote has three lines. R1,750 before VAT becomes R2,012.50. Try the renovation request to see a partial estimate with export paused.",
  },
  invoice: {
    task: "Cape Cycle Co just paid. Find invoice F102 and select “Payment just arrived” below the draft. How much is left to chase?",
    lesson:
      "R0 left to chase. A last-minute payment check can prevent an awkward reminder. In Make, repeat this check just before sending.",
    name: "Invoice chaser",
    short: "Invoices",
    icon: "calendar-clock",
    unit: "invoices",
    goal: "Check which accounts need a reminder and draft it for review.",
    try: "Choose the overdue invoice, then simulate a payment. Check the amount you still need to follow up.",
    next: "Build a safer reminder workflow",
    learn:
      "Practise scheduling checks in Make, reading the latest payment status and keeping an approval step before a reminder goes out.",
    course: "automation-basics",
    demo: "invoice-chaser",
    link: "Watch the free invoice build",
    check:
      "Try the sample payment before approving a draft. Check that the paid invoice drops out of the follow-up queue.",
  },
  enquiry: {
    task: "Choose the Afrikaans example. Johan needs his fridge fixed. What do you still need to ask him before offering a time?",
    lesson:
      "Johan never gave a time. The reply asks when he is available and leaves the price and booking for a person to confirm.",
    name: "WhatsApp assistant",
    short: "WhatsApp",
    icon: "message-circle-more",
    unit: "enquiries",
    goal: "Turn a pasted enquiry into a job card and an editable reply.",
    try: "Switch to the Afrikaans example. Check which details the customer supplied and which questions the reply asks.",
    next: "Teach AI how to handle enquiries",
    learn:
      "Practise giving AI examples and rules for missing details. Then learn to pass structured job cards to the right person in Make.",
    course: "ai-basics",
    demo: "try-ai",
    link: "Try the free AI lesson",
    check:
      "Check the fields against the original message. The reply should ask for missing details without promising a time or price.",
  },
  receipts: {
    task: "Select “Add expense” for the example receipt, then “Load example” to try the same slip again. Can you accidentally count it twice?",
    lesson:
      "The supplier and receipt number already match a saved row. The total stays at R460.00. This is a check you can build into an expense workflow.",
    name: "Receipt extractor",
    short: "Receipts",
    icon: "receipt-text",
    unit: "receipts",
    goal: "Read a receipt, check the figures and save an expense register.",
    try: "Add the example to your expenses. Load the same example again and look for the duplicate warning.",
    next: "Take receipts from photo to spreadsheet",
    learn:
      "Learn how Make collects slips and how to review extracted rows against source totals before you use them in a monthly report.",
    course: "spreadsheets-reporting",
    demo: "invoice-extractor",
    link: "Watch the free receipt build",
    check:
      "The sample slip totals R460.00 including R60.00 VAT. Check every digit on your original before recording a row.",
  },
  leads: {
    task: "Find Thandi’s second enquiry. Select the duplicate row and check why it has no draft.",
    lesson:
      "The phone numbers match after formatting, even with different names. Grouping records gives Thandi one follow-up instead of two.",
    name: "Lost-lead finder",
    short: "Leads",
    icon: "user-search",
    unit: "leads",
    goal: "Find unanswered opportunities in a lead export and plan your next call.",
    try: "Change the follow-up interval and check the list again. Look for closed and duplicate enquiries before you draft a message.",
    next: "Keep enquiries moving with Make",
    learn:
      "Learn to capture a new lead, assign responsibility and build a follow-up schedule with a record of what happened.",
    course: "automation-basics",
    demo: "demos",
    link: "See real automation builds",
    check:
      "Inspect why each lead is included or skipped. Check the latest status and permission to contact before using a draft.",
  },
};
export function url(id, view = "course", source = "playground") {
  const target = new URL("https://build.cogniz.online/");
  const item = catalog[id],
    d = item.demo;
  let page = view;
  if (view === "demo") page = ["try-ai", "demos"].includes(d) ? d : "demo";
  if (view === "membership") target.hash = "price";
  else {
    target.searchParams.set("cogniz_courses", "1");
    target.searchParams.set("view", page);
  }
  if (page === "course") target.searchParams.set("course", item.course);
  if (page === "demo") target.searchParams.set("demo", d);
  target.searchParams.set("utm_source", source);
  target.searchParams.set("utm_medium", "referral");
  target.searchParams.set("utm_campaign", "business_automations");
  target.searchParams.set("utm_content", id + "_" + view);
  return target.href;
}
