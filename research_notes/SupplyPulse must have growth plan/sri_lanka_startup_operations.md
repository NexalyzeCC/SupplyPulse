# Sri Lanka Startup Operations: Entity, Payments, Tax, Data Protection, Funding (as of 29 Nov 2026)

> Scope note: these notes were researched on 29 Nov 2026 with a limited budget of about 16 tool calls. Most ecosystem sources are Sri Lankan news sites or consultancy and affiliate blogs, and several conflict. Items marked **[VERIFY]** need a licensed company secretary, a chartered accountant or tax advisor, or a lawyer to confirm. Items marked **[background, not verified this session]** come from the researcher's prior knowledge and must be checked at the official URL given. None of this is legal or tax advice.

## 1. Company formation in Sri Lanka (eROC, Pvt Ltd vs sole proprietorship, equity)

### Takeaway
A Private Limited company registered through the Registrar of Companies' online eROC portal costs about LKR 12k–15k in government fees, or about LKR 25k–60k all-in with a company secretary. It typically takes about 1–2 weeks. For a 3-founder team that wants to raise money and sign enterprise contracts, a Pvt Ltd is the standard choice. Every fee figure below comes from consultancy blogs, so confirm them against the official schedule at eroc.gov.lk.

### Cited Findings
- **Government fees (sources conflict):**
  - Name reservation: LKR 2,600, with incorporation at LKR 5,200 "per the 2026 gazette, excluding VAT" — [anandasirisena.lk 2026 guide](https://anandasirisena.lk/pvt-ltd-company-registration-sri-lanka/).
  - Other guides give a LKR 2,000 base plus 18% VAT (LKR 2,360) for the name, and Form 1 (incorporation) at LKR 4,000 base (LKR 4,720 with VAT) — [360accountants.lk cost guide 2025](https://360accountants.lk/cost-of-registering-a-business-in-sri-lanka-2025/); [lankasolve.lk](https://lankasolve.lk/guides/sri-lanka-business-registration/).
  - One source puts the minimum statutory fee for a single-shareholder Pvt Ltd at LKR 11,800, plus LKR 2,360 for the name — [360accountants.lk](https://360accountants.lk/complete-guide-to-private-limited-company-registration-in-sri-lanka/).
  - Form 18 (director consent, filed once per director) and Form 19 (company secretary consent) are each about LKR 2,000–2,300 + VAT. For 3 founder-directors that means 3 × Form 18 — [br.lk 2026](https://br.lk/blog/business-registration-in-sri-lanka/); [lankawebsites.com 2026](https://lankawebsites.com/blog/corporate/starting-a-private-limited-company-in-sri-lanka-2026-step-by-step-guide).
- **Process and requirements:** online through eROC.
  - Reserve the name.
  - File Form 1, Forms 18 and 19, and the Articles of Association.
  - Appoint a **licensed company secretary**, which is mandatory.
  - File beneficial ownership forms (BO 05 / BO 01).
  - Get a digital signature for each signatory (about LKR 5,000–10,000 each, per one estimate) — [360accountants.lk step-by-step](https://360accountants.lk/private-limited-company-registration-sri-lanka-pvt-ltd-step-by-step-guide/); [vjmglobal.com](https://www.vjmglobal.com/feeds/blog/private-limited-company-registration-sri-lanka-india).
- **After incorporation:** register for a TIN with the IRD, file beneficial ownership disclosures, and register for EPF/ETF once there are employees — [360accountants.lk](https://360accountants.lk/complete-guide-to-private-limited-company-registration-in-sri-lanka/).
- **Timeline:**
  - 7–14 business days after full submission — [360accountants.lk](https://360accountants.lk/private-limited-company-registration-sri-lanka-pvt-ltd-step-by-step-guide/).
  - 5–7 business days — [vjmglobal.com](https://www.vjmglobal.com/feeds/blog/private-limited-company-registration-sri-lanka-australia).
  - eROC publishes no official turnaround time — [lankasolve.lk](https://lankasolve.lk/guides/sri-lanka-business-registration/).
- **All-in cost** with professional fees: about LKR 25,000–60,000 — [360accountants.lk cost guide](https://360accountants.lk/cost-of-registering-a-business-in-sri-lanka-2025/).
- **Payment gateways require registration:** WebXPay and bank payment gateways need a business registration certificate (sole proprietorship, partnership or Pvt Ltd) and a bank account in the same business name — [synthora.lk 2026](https://synthora.lk/blog/payment-gateway-sri-lanka-guide).

### Inferences
- **Pvt Ltd vs sole proprietorship:**
  - A sole proprietorship or partnership is registered with the Divisional Secretariat or Provincial Council, not eROC. It gives no limited liability and no way to issue shares to co-founders or investors.
  - For 3 co-founders, a planned ~$100k raise, and B2B contracts with exporters that want to sign with a company, a Pvt Ltd is the practical choice.
  - Recurring costs to budget for a Pvt Ltd: a company secretary retainer, annual return filing, audited accounts, and corporate tax filing. **[VERIFY with a company secretary]**
- **Equity basics** [background, not verified this session]:
  - Founders normally subscribe for ordinary shares at incorporation.
  - A shareholders' agreement should cover:
    - vesting, for example 4 years with a 1-year cliff, implemented in Sri Lanka through share buy-back or transfer clauses, since US-style "reverse vesting" needs local drafting;
    - good-leaver and bad-leaver terms;
    - IP assignment of all pre-incorporation code to the company;
    - reserved matters and deadlock resolution;
    - pre-emption rights, drag-along and tag-along rights.
  - Investors will check that the IP assignment is in place. A local corporate lawyer should draft the agreement. The Articles can include the transfer restrictions. **[VERIFY]**
- **Order of steps:** The IP and code built so far should be assigned to the new company at or right after incorporation.

### Gaps
- No official 2026 eROC fee schedule was retrieved. The figures conflict by about ±LKR 1,000 per form.
- No Sri Lankan source was found on standard founder vesting practice or on Companies Act No. 7 of 2007 constraints such as share buy-back solvency tests.
- Annual compliance costs (company secretary retainer, audit fees) for a small Pvt Ltd were not sourced.

## 2. Getting paid internationally: Stripe, Merchant of Record providers, foreign entities

### Takeaway
As of Nov 2026, Stripe still does not onboard Sri Lankan businesses. **Lemon Squeezy closed to new sellers on 16 Nov 2026 and stops processing on 31 Mar 2027.** Its successor, Stripe Managed Payments, does not accept Sri Lanka-based businesses. That leaves two realistic routes:
- **(a)** A Merchant of Record (MoR) that accepts Sri Lankan sellers and pays out by SWIFT wire or Payoneer: Paddle, Dodo Payments, Creem, and possibly Polar.
- **(b)** A foreign entity, such as a US LLC or C-corp, or a UK Ltd, used to access Stripe directly.

The existing Stripe Checkout code in SupplyPulse cannot be used by a Sri Lankan Pvt Ltd as-is.

### Cited Findings
- **Stripe:**
  - Several 2026 guides agree that Sri Lanka is not a supported country for standard Stripe accounts. The workaround is to form a company in a supported country (US LLC or UK Ltd). These sources sell formation services, so treat them with caution — [bizbirthlk.com "Why Stripe doesn't work in Sri Lanka"](https://bizbirthlk.com/insights/why-stripe-doesnt-work-in-sri-lanka); [easybrise.com 2026](https://easybrise.com/formation/stripe-account-from-sri-lanka); [entryly.net 2026](https://entryly.net/blog/accept-international-credit-card-payments-sri-lanka).
  - **[VERIFY at https://stripe.com/global]**
- **Lemon Squeezy shutdown** (reported by MoR Finder, last updated 19 Nov 2026; it quotes Lemon Squeezy saying "We won't be able to extend that deadline") — [merchantofrecordfinder.com](https://www.merchantofrecordfinder.com/blog/lemon-squeezy-shutting-down); also [dev.to/getpaidatlas](https://dev.to/getpaidatlas/lemon-squeezy-is-shutting-down-where-to-move-if-stripe-managed-payments-doesnt-cover-your-country-2gm3):

  | Date | Event |
  |---|---|
  | 16 Nov 2026 | New store sign-ups closed |
  | 2 Dec 2026 | Migration Hub to Stripe Managed Payments opens |
  | Mid-Jan 2027 | Latest recommended migration start |
  | 31 Mar 2027 | Lemon Squeezy stops processing transactions, including renewals |

  - **Do not build on Lemon Squeezy.**
- **Stripe Managed Payments** (Stripe's own MoR, built by the Lemon Squeezy team):
  - Accepts businesses in only 37 countries: the EU, US, UK, CA, AU, JP, SG, HK, CH, NO and LI.
  - **Sri Lanka is among the 80 Lemon Squeezy payout countries that are not eligible.**
  - Standard fee is 3.5% on top of Stripe card fees. Migrating stores get 1.5% until 1 Dec 2027.
  - Source: [merchantofrecordfinder.com](https://www.merchantofrecordfinder.com/blog/lemon-squeezy-shutting-down).
- **Alternatives for software companies based in Sri Lanka** (per the same source): Paddle, Payhip, Digistore24, Dodo Payments, Creem, Freemius, Nuvei — [merchantofrecordfinder.com](https://www.merchantofrecordfinder.com/blog/lemon-squeezy-shutting-down).
- **Polar:** sources conflict. One comparison table marks Sri Lanka as supported, with payouts via Stripe Connect Express. Another directory leaves Polar out of the options for Sri Lanka — [founderpayouts.com (checked 2026-11-03)](https://founderpayouts.com/guides/paddle-alternatives/); [dev.to/getpaidatlas](https://dev.to/getpaidatlas/lemon-squeezy-is-shutting-down-where-to-move-if-stripe-managed-payments-doesnt-cover-your-country-2gm3).
  - Payouts through Stripe Connect to a Sri Lankan bank are doubtful given Stripe's coverage. **[VERIFY]**
- **Paddle:**
  - Paddle's developer docs list Sri Lanka (LK, USD, tax-inclusive) as a supported **buyer market**. That page says nothing about where sellers can be based or where payouts go — [Paddle developer docs: supported countries](https://developer.paddle.com/concepts/sell/supported-countries-locales.md).
  - Third-party summary of payouts: monthly; a balance over the $100 minimum on the 1st is paid by the 15th; by wire or Payoneer; "none for most countries, $15 SWIFT fee may apply in some." Not confirmed against Paddle's own payout docs — [founderpayouts.com](https://founderpayouts.com/guides/paddle-alternatives/); [getpaidatlas.com/provider/paddle](https://getpaidatlas.com/provider/paddle).
  - Paddle's standard pricing (5% + $0.50 per transaction) is background knowledge, not verified this session; check https://www.paddle.com/pricing.
- **Lemon Squeezy fees, for reference only (it is closing):** 5% + 50¢. Sri Lanka was on its bank payout list, with a 1% fee on non-US payouts and a $50 minimum — [lilachbullock.com](https://www.lilachbullock.com/lemon-squeezy-fees-and-payouts/); [flowclique.com Oct 2026](https://www.flowclique.com/2026/10/lemon-squeezy-supported-countries.html).
- **Payoneer:**
  - Reported to allow withdrawals to Sri Lankan bank accounts in LKR — [lilachbullock.com Payoneer in Sri Lanka 2026](https://www.lilachbullock.com/payoneer-in-sri-lanka/); [advice.lk 2026](https://advice.lk/how-to-withdraw-online-money-in-sri-lanka/).
  - Sri Lanka is not on Payoneer's flat-fee same-country withdrawal list.
  - The reliable test is to try sign-up. **[VERIFY]**
- **Dodo Payments and Creem:** they appear on the list of options for Sri Lanka, but **no first-party payout terms for Sri Lanka were retrieved**.

### Inferences
- **Recommended path for the international (USD) launch:**
  1. Apply to Paddle first. It is a mature MoR that handles EU/UK VAT and US sales tax and pays out by wire or Payoneer.
  2. Use Dodo Payments or Creem as a backup. Both market to sellers outside Stripe's coverage.
  3. Either option means replacing the Stripe Checkout/Billing integration in `create-checkout`, `billing-portal`, `stripe-webhook` and `stripe-tiers.js` with the MoR's checkout and webhooks.
  4. With an MoR, the MoR is the seller of record. SupplyPulse invoices the MoR, which is an export of services, and receives the payouts.
- **Foreign-entity route** [background, not verified this session; check the official pages]:
  - Stripe Atlas: Delaware C-corp or LLC, about $500 one-off plus a registered agent from year 2 (about $100/yr). Annual costs include the Delaware franchise tax, which is $300 minimum for a C-corp using the assumed-par method, and Form 5472/1120 filings for a foreign-owned company. Penalties for missing these are large. Check https://stripe.com/atlas.
  - Firstbase offers similar services.
  - UK Ltd: Companies House incorporation is cheap, but it requires a UK registered office, confirmation statements, and filings with HMRC.
  - Singapore Pte Ltd: needs a local resident director, which typically costs thousands of USD a year.
  - Estonia e-Residency: needs a contact-person service and Estonian accounting.
- **Tax risk of a foreign entity** [VERIFY with an accountant]:
  - A foreign company managed from Colombo by Sri Lankan residents can be treated as Sri Lankan tax resident if central management and control is in Sri Lanka.
  - Profits it keeps offshore also lose the 15% export rate in Section 3, which requires remittance through a Sri Lankan bank.
  - At a $50–175/month burn, the yearly compliance costs of a US entity (franchise tax, registered agent, a US CPA for Form 5472, and possibly double-filing) are large relative to the business. The MoR route is cheaper until revenue or investors justify a Delaware flip.
- **Fundraising structure:** A future flip to a Delaware or Singapore holding company is common for South Asian startups raising from foreign VCs. It can be done later, and it needs CBSL approval for outward investment and share swaps. **[VERIFY]**

### Gaps
- Not confirmed from first-party sources:
  - Paddle seller-eligibility and payout pages for Sri Lanka;
  - Dodo Payments, Creem and Polar first-party terms for Sri Lankan sellers;
  - Stripe's official country list;
  - Wise Business availability for Sri Lankan companies. This was not researched; Wise has historically had limited support for LK businesses.
- No primary-source 2026 pricing was retrieved for Stripe Atlas, Firstbase, a UK Ltd or e-Residency.

## 3. Local payments (LKR): PayHere, Genie Business, WebXPay, bank transfer, LankaPay

### Takeaway
For annual B2B contracts with Sri Lankan exporters, **bank transfer against a VAT-compliant invoice** is the norm and the cheapest option. Card gateways are useful mainly for self-serve monthly plans:
- **PayHere:** recurring billing on paid tiers, card fees about 2.7–3.3%.
- **WebXPay:** positioned for subscriptions.
- **Dialog Genie:** works without a registered company, but historically had no recurring billing.

All fee figures come from affiliate or comparison blogs and conflict with each other.

### Cited Findings
- **PayHere tiers** (one 2026 blog):

  | Tier | Card fee | Monthly fee | Notes |
  |---|---|---|---|
  | Lite | 3.3% | None | LKR 200,000/month cap |
  | Plus | 2.99% | LKR 3,990 | Adds recurring billing |
  | Premium | 2.69% | LKR 9,990 | |

  Sources: [synthora.lk 2026](https://synthora.lk/blog/payment-gateway-sri-lanka-guide); [hypesrilanka.com mid-2026](https://www.hypesrilanka.com/best-payment-gateway-for-ecommerce-in-sri-lanka-2026/).
  - Another guide gives a range of 2.69%–3.90% per transaction, plus 1% on foreign currency and 0.5% on premium cards — [br.lk 2026](https://br.lk/blog/payment-gateway-sri-lanka/).
  - **[VERIFY at payhere.lk/pricing]**
- **WebXPay:**
  - Described as "purpose-built" for memberships, recurring software subscriptions and continuous invoicing. Published card rates: Starter 3.50%, Economy 2.90%, Business 2.50%, on annual subscription tiers — [synthora.lk](https://synthora.lk/blog/payment-gateway-sri-lanka-guide); [br.lk](https://br.lk/blog/payment-gateway-sri-lanka/).
  - An old figure of LKR 21,600–47,880/year is stale (about 2,000+ days old) — [devathon.com](https://devathon.com/top-10-best-payment-gateways-sri-lanka/).
- **Dialog Genie (Genie Business):** suggested for "no registered business yet." Older sources list no recurring billing — [synthora.lk](https://synthora.lk/blog/payment-gateway-sri-lanka-guide); [tectera.com](https://tectera.com/top-10-best-payment-gateways-in-sri-lanka/).
- **Onboarding:** WebXPay and bank gateways require a business registration certificate and a bank account in the same name. PayHere Lite is the easiest to start with — [synthora.lk](https://synthora.lk/blog/payment-gateway-sri-lanka-guide).
- **LankaQR:** the national QR standard, operated through LankaPay — [Wikipedia: LankaQR](https://en.wikipedia.org/wiki/LankaQR).

### Inferences
- **Plan for selling to local exporters:** invoice annually in LKR and collect by bank transfer (CEFTS, the LankaPay instant transfer). Add PayHere Plus later if self-serve monthly plans are offered locally.
- **Code change needed:** gateway webhooks would need a new handler. The current Stripe-shaped tier mapping in `stripe-tiers.js` would have to be generalised.

### Gaps
- No first-party pricing pages for PayHere, WebXPay or Genie were retrieved.
- Not researched: LankaPay CEFTS fees for businesses, and PayHere's acceptance of foreign cards on recurring plans.

## 4. CBSL foreign-exchange rules for receiving service-export proceeds

### Takeaway
Foreign-currency proceeds from services provided to non-residents must be **repatriated to Sri Lanka within 180 days** of providing the service. They are **not subject to mandatory conversion to LKR**: CBSL withdrew that requirement for services in 2022. The June 2026 CBSL rules, which require monthly conversion by the 10th of the following month, apply to **goods** exporters. MoR payouts arriving by SWIFT or Payoneer into a Sri Lankan bank should therefore be able to stay in USD in a foreign-currency business account. **[VERIFY with your bank and the CBSL Foreign Exchange Department]**

### Cited Findings
- **180-day repatriation, no mandatory conversion:** "Proceeds received from export of services/services provided to non-residents are also required to [be] repatriated to Sri Lanka within 180 days. However, they are not subject to the mandatory conversion." — [Department of Foreign Exchange FAQ](https://www.dfe.lk/web/index.php?option=com_content&view=article&id=402&Itemid=742&lang=en).
- **2022 relaxation:** CBSL "has withdrawn the mandatory requirement to convert service export receipts/proceeds." The 180-day repatriation requirement "remains unchanged" — [CBSL news: relaxation of mandatory conversion on service export receipts](https://www.cbsl.gov.lk/en/news/relaxation-of-the-mandatory-conversion-requirement-on-service-export-receipts-proceeds).
- **2024 rules cover services:** the 2024 export proceeds rules (Gazette 2391/02, 1 Jul 2024) define export proceeds to include payments in foreign exchange to Sri Lankan residents for professional and business services provided to non-residents — [Gazette 2391/02 (dfe.lk PDF)](https://www.dfe.lk/web/images/rdevelopment/63e70e8cb96a7322ee3cd972b85f4c1f-128a9daa70880911f3dec22020f5b7c7-Export-Proceeds.pdf).
- **June 2026 rules:** "Repatriation of Export Proceeds into Sri Lanka Rules No. 2 of 2026." Exporters **of goods** must convert residual monthly foreign-currency proceeds to LKR by the 10th of the next month, after paying authorised expenses. The rules take effect once Parliament approves them. The article does not mention services or BFCAs — [LBO, 11 Jun 2026](https://www.lankabusinessonline.com/2026/06/11/cbsl-updates-export-proceeds-rules-mandates-monthly-rupee-conversion/); gazette PDF [2492/10](https://www.cbsl.gov.lk/sites/default/files/cbslweb_documents/laws/cdg/gazette_no_2492_10_e.pdf).
- **Practitioner explainer** on repatriation and conversion — [Daily FT column](https://www.ft.lk/columns/Repatriation-of-export-proceeds-into-Sri-Lanka-and-conversion-A-practical-perspective/4-793764).

### Inferences
- **Account setup:** a USD Business Foreign Currency Account (BFCA) at a licensed commercial bank is the usual account for receiving SWIFT or Payoneer payouts.
- **Records:** keep MoR payout statements and invoices to evidence service-export receipts. These records also support the 15% tax rate in Section 5, which depends on remittance through a Sri Lankan bank.
- **Risk of holding money offshore:** leaving funds in a Payoneer wallet beyond 180 days could breach the repatriation rule.

### Gaps
- BFCA eligibility rules and permitted debits were not retrieved from the CBSL Foreign Exchange Act directions.
- It is unconfirmed whether Rules No. 2 of 2026 have received parliamentary approval, and whether any later rule extends conversion to services.

## 5. Tax: income tax on service exports, VAT and SSCL on local sales, sales tax abroad

### Takeaway
- **Income tax:** from YA 2025/26, income from services provided to overseas clients is taxed at a **maximum of 15%** under Inland Revenue (Amendment) Act No. 2 of 2025. It was previously exempt for many individuals and partnerships. The 15% rate applies only to amounts **remitted through a Sri Lankan bank**. The standard corporate rate is 30%. **[VERIFY company vs individual treatment]**
- **Local SaaS sales:** VAT at 18% applies once turnover passes the registration threshold (LKR 60m/12 months or LKR 15m/quarter is cited). SSCL was not researched.
- **EU/UK/US VAT and sales tax:** a Merchant of Record removes this obligation for SupplyPulse.

### Cited Findings
- **The 15% rate:**
  - The IRD confirms income from providing services to overseas clients is taxed at a maximum of 15% from the 2025/26 year of assessment, rather than the standard 18/24/30/36% rates — [Ada Derana](https://adaderana.lk/news/cmsx0ov0m0000356pcdzgztbg); [The Morning](https://www.themorning.lk/articles/Swp87w2VmHpdIu0h6rgA).
  - Parliament passed the Inland Revenue (Amendment) Bill in March 2025, which became Act No. 02 of 2025. The Deputy Minister said it reduces tax on IT service exports from 30% to 15% — [OnLanka](https://www.onlanka.com/news/sri-lanka-passes-inland-revenue-amendment-bill-introducing-15-tax-on-it-service-exports.html).
- **Remittance condition:** only the portion remitted to a Sri Lankan bank qualifies for 15%. Income kept offshore may fall back to progressive rates of up to 36% for individuals — [erpa.lk 2025-26](https://erpa.lk/insights/sri-lanka-foreign-service-income-tax-2025-26); [simplebooks.com](https://simplebooks.com/srilanka/service-exporters-tax-2025/); [taxadvisor.lk](https://www.taxadvisor.lk/article/sei).
- **Foreign tax credit:** reported as available up to 15% paid abroad — [erpa.lk](https://erpa.lk/insights/sri-lanka-foreign-service-income-tax-2025-26).
- **Industry reaction:** ISACA Sri Lanka warned the change brings service exporters into the tax net for the first time — [The Morning](https://www.themorning.lk/articles/EC1Jmp5DLApc4hsG95RC).
- **Sources conflict on scope:** some describe a flat 15% rate and others a maximum rate, and they differ on whether it applies to companies, individuals or both. **Check the Act text or an IRD ruling** — [counselit.com](https://counselit.com/new-tax-changes-for-2025-sri-lanka/); [lankanewsweb.net](https://lankanewsweb.net/archives/257445/exported-services-income-to-face-15-tax-under-new-assessment-rules/).
- **Digital platform income:** individuals earning through digital platforms must declare it in self-assessment returns — [Ada Derana](https://adaderana.lk/news/cmsx0ov0m0000356pcdzgztbg).
- **VAT on non-resident digital services (inbound):**
  - 18% VAT on digital services, including SaaS and cloud, supplied by non-residents to Sri Lankan customers. Legal basis: VAT (Amendment) Act No. 4 of 2025 and Gazette 2443/30 — [taxadvisor.lk](https://www.taxadvisor.lk/article/dvt); [vatupdate.com Jul 2025](https://www.vatupdate.com/2025/07/10/sri-lanka-to-implement-18-vat-on-cross-border-digital-services/).
  - The effective date conflicts across sources:

    | Reported date | Source |
    |---|---|
    | 1 Oct 2025 (original) | [taxadvisor.lk](https://www.taxadvisor.lk/article/dvt) |
    | 1 Apr 2026 (postponed) | [payproglobal.com](https://payproglobal.com/saas-sales-tax/sri-lanka/); [fonoa.com](https://www.fonoa.com/resources/blog/sri-lanka-imposes-vat-cross-border-digital-services) |
    | 1 Jul 2026 | [trykintsugi.com](https://trykintsugi.com/sales-tax-guides/apac/sri-lanka) |

  - B2B supplies are reportedly handled by reverse charge, with B2C supplies charged by the provider — [trykintsugi.com](https://trykintsugi.com/sales-tax-guides/apac/sri-lanka).
  - Cited registration threshold: LKR 60m over 12 months or LKR 15m over 3 months — [vatupdate.com](https://www.vatupdate.com/2025/07/10/sri-lanka-to-implement-18-vat-on-cross-border-digital-services/).

### Inferences
- **Relevance of inbound VAT to SupplyPulse:**
  - It affects SupplyPulse's own purchases. Netlify, Supabase, OpenAI and similar tools may now add 18% VAT on B2C supplies, or a VAT-registered Pvt Ltd may need to self-account by reverse charge.
  - It also affects competitiveness. Foreign SaaS competitors selling to Sri Lankan exporters now carry the same 18% VAT, which levels the field.
- **Local sales by SupplyPulse:**
  - Supplies to Sri Lankan exporters are local taxable supplies. VAT registration is mandatory only above the threshold, which is unlikely to be reached early.
  - Exported services are generally zero-rated for VAT. **[VERIFY]**
- **SSCL** [background, not verified]: the Social Security Contribution Levy (2.5% on turnover above about LKR 120m/yr, with specific relief for some exports) is unlikely to apply at early stage. **[VERIFY with an accountant]**
- **Withholding tax:** Sri Lankan customers may withhold tax on service fees paid to a resident company in some cases. Foreign customers or MoRs generally do not withhold US tax on non-US sellers if a W-8BEN-E is filed. **[VERIFY]**
- **Foreign VAT and sales tax:** with an MoR (Paddle, Dodo, Creem), the MoR is the legal seller. It collects and remits EU/UK VAT and US state sales tax, so SupplyPulse has no foreign VAT registrations. Selling direct to EU B2B customers would usually fall under reverse charge, with VAT numbers on invoices, but US state SaaS sales-tax nexus is complex. This is the main reason to use an MoR.

### Gaps
- No primary IRD text was retrieved for the 15% rate's application to **companies** vs individuals, or for the exact remittance and qualifying-income conditions.
- The final commencement date of the digital-services VAT was not confirmed. SSCL was not researched.
- Not retrieved: the KPMG, PwC and EY Sri Lanka 2025/26 tax guides. The planned search of them did not fit the budget.

## 6. Data protection: Sri Lanka PDPA No. 9 of 2022 (amended 2025) and GDPR

### Takeaway
- **The PDPA was amended by Act No. 22 of 2025** (certified 30 Oct 2025).
- **Gazette No. 2498/16 (22 Jul 2026)** sets **1 January 2027** as the commencement date for sections 2–3, Part I and Part III. These parts contain the core processing obligations and the controller/processor duties, including the Data Protection Officer (DPO) rules. Both points come from ReadMe.lk; the Gazette itself was not retrieved.
- The Data Protection Authority (DPA) website still shows the superseded March 2025 date.
- For EU business contacts, GDPR Art. 3(2) and Art. 27 (EU representative) can apply to a non-EU SaaS that offers services to EU customers.

### Cited Findings
- **Amendment timeline:**

  | Date | Event |
  |---|---|
  | 27 Mar 2025 | Amendment Bill published |
  | 8 May 2025 | Presented to Parliament |
  | 21 Oct 2025 | Passed |
  | 30 Oct 2025 | Certified |
  | 22 Jul 2026 | Gazette 2498/16 sets 1 Jan 2027 commencement for ss. 2–3, Part I and Part III |

  Source: [ReadMe.lk Digital Policy Watch](https://readme.lk/digital-policy-watch/personal-data-protection-amendment-act-no-22-of-2025/), page last verified 1 Sep 2026.
- **Key changes in the amendment** (same source):
  - Fixed commencement windows removed; the Minister sets dates by Gazette.
  - Data subject requests: the response period changes from 21 working days to **one month**, extendable by up to 2 more months with notice.
  - DPO: risk-based categories set by DPA guidelines, and a third-party DPO is allowed.
  - Data protection impact assessment (DPIA): submitted to the DPA only on its written request; prior consultation removed.
  - Cross-border transfers: must meet listed conditions and use an instrument specified in a DPA directive.
  - Appeals process rewritten.
- **Earlier dates superseded:** the Cabinet decided to postpone the March 2025 enforcement by at least 6 months pending the amendment — [Ministry of Digital Economy (mode.gov.lk)](https://mode.gov.lk/blog/PDPA).
- **Stale DPA site:** the DPA site still lists 18 Mar 2025 for Parts I, II, III and VII. **This is superseded** — [dpa.gov.lk/est.php](https://www.dpa.gov.lk/est.php); [dpa.gov.lk](https://www.dpa.gov.lk/).
- **Law-firm analysis** of the Bill — [F J & G de Saram](https://www.fjgdesaram.com/news-insights/dissecting-the-provisions-of-the-amendment-bill-amending-the-personal-data-protection-act).
- **Tracker** — [DataGuidance: Sri Lanka](https://www.dataguidance.com/jurisdictions/sri-lanka).

### Inferences
- **SupplyPulse is mainly a controller.** It holds user accounts and alert-recipient emails. Supplier news signals are mostly about companies, but they may include named individuals such as executives.
- **Preparation before 1 Jan 2027:**
  - privacy notice;
  - lawful basis mapping;
  - process for data subject requests (one-month response);
  - DPO designation if the DPA guidelines' risk categories catch SupplyPulse (a founder or a third party can serve);
  - cross-border transfer instrument for Supabase, OpenAI, Tavily, Netlify and Resend, all hosted abroad, once the DPA issues its directive.
- **GDPR** [background, not verified this session]:
  - Offering a SaaS to EU businesses triggers GDPR Art. 3(2)(a) for any personal data processed, such as EU users' names and emails. See https://gdpr-info.eu/art-3-gdpr/.
  - **Art. 27** requires a written EU representative unless processing is "occasional," excludes large-scale special-category data, and is unlikely to risk individuals' rights. See https://gdpr-info.eu/art-27-gdpr/.
  - Ongoing B2B SaaS processing is usually not "occasional," so budget for a representative service (commonly a few hundred EUR/year). The UK has an equivalent UK representative requirement.
  - Enterprise customers will ask for a Data Processing Agreement (DPA) and the EU Standard Contractual Clauses (SCCs) for transfers to Sri Lanka, which has no EU adequacy decision.
- **Note:** the PDPA's extraterritorial scope also covers processing of data of people in Sri Lanka by foreign processors. **[VERIFY]**

### Gaps
- Gazette 2498/16 itself was not retrieved. The 1 Jan 2027 date rests on ReadMe.lk's summary.
- It is unclear whether DPA guidance (DPO categories, transfer instruments, registration fees) has been issued as of Nov 2026.
- GDPR Art. 27 representative pricing was not sourced.

## 7. Funding and support programmes (Sri Lanka and global credits)

### Takeaway
The most active local early-stage capital in 2026:
- **HLAB fund:** Hatch + Lankan Angel Network + BOV Capital, targeting LKR 3bn (about $9m), launched 20 Oct 2026, for **Sri Lanka-incorporated** companies.
- **Lankan Angel Network (LAN)** and **Blue Ocean Ventures (BOV Capital)**.
- **nVentures:** described as Sri Lanka's first MAS-licensed foreign VC.
- **Hatch programmes:** First Capital Startup Nation.
- **SLASSCOM Xcellerate.**

Government support is thin and slow: ICTA Spiralation with historical $5k seed grants, the NSF Start-Up Grant, and a promised government fund-of-funds whose launch is unconfirmed.

**Acornic Ventures** is a travel-tech venture studio within Acorn Group, which may limit its fit for a supply-chain risk product.

### Cited Findings
- **HLAB fund:** Hatch, LAN and BOV Capital launched a fund targeting LKR 3bn (about $9.06m) for early and growth-stage companies **incorporated in Sri Lanka**. It was announced 20 Oct 2026 at the First Capital Startup Nation finale. First Capital Holdings is anchor LP with LKR 300m — [Lanka Business News](https://www.lankabusinessnews.com/lkr-3-billion-hlab-fund-launched-to-help-sri-lankan-businesses-scale/); [Dealroom](https://app.dealroom.co/news/note/sri-lanka-s-hlab-venture-fund-targets-9-06m-to-scale-local-startups).
- **First Capital Startup Nation by Hatch:** a programme for Sri Lankan and South Asian startups — [Lanka Business News](https://www.lankabusinessnews.com/first-capital-startup-nation-by-hatch-opens-new-pathways-for-sri-lankan-and-other-south-asian-startups/).
- **Hatch Fund Singapore:** first disclosed investment in Jan 2026, about $650k in Cultive8 — [Ada Derana Biz](https://bizenglish.adaderana.lk/hatch-fund-singapore-makes-first-investment-in-cultive8-a-globally-scaling-agri-tech-startup/); [Wikipedia: Hatch (Sri Lanka)](https://en.wikipedia.org/wiki/Hatch_(Sri_Lanka)).
- **LAN:**
  - More than Rs. 2bn invested since 2012 — [Business Today](https://businesstoday.lk/launch-of-lanka-angel-network/?pdf=10095).
  - A Shizune directory (Nov 2026) ranks LAN's VC fund first by deal count (18), with typical rounds of about $11k–$616k. This is third-party data — [Shizune](https://shizune.co/investors/investors-sri-lanka).
- **Blue Ocean Ventures:** a BOI-approved Sri Lankan VC. LAN grew out of Venture Engine 2012, conceived by BOV and the Indian Angel Network — [StartupRanking](https://www.startupranking.com/blue-ocean-ventures).
- **nVentures:** "Sri Lanka's first MAS-licensed foreign VC," reported to have invested over $1.5m in Sri Lankan startups (Aug 2025) — [Daily FT](https://www.ft.lk/financial-services/nVentures-emerges-as-Sri-Lanka-s-first-MAS-licenced-foreign-VC/42-779749); [Daily Mirror](https://www.dailymirror.lk/business-news/nVentures-invests-over-US-1-5mn-in-SL-start-ups/273-315782).
- **SLASSCOM Xcellerate:** described as preparing "investment-ready startups." Only the headline was seen — [Daily Mirror](https://www.dailymirror.lk/print/business-news/SLASSCOMs-Xcellerate-powers-countrys-next-wave-of-investment-ready-startups/273-340005).
- **ICTA Spiralation:**
  - Historically 75% of project cost up to $5,000 (2010 launch) — [Sunday Times 2010](https://www.sundaytimes.lk/100808/It/it04.html).
  - Later described as $5,000 seed per startup, about 10 startups a year, plus training, hackathons and promotion — [ICTA: startup support initiatives](https://www.icta.lk/media/news/startup-support-initiatives-by-icta); [EconomyNext](https://economynext.com/ictas-spiralation-fine-tunes-sri-lankan-tech-startups-38259/).
- **ICTA HealthTech partnership:** with Asiri Health, Jan 2026. It shows ICTA still runs sector accelerators — [businessgossips.lk](https://businessgossips.lk/2026/01/08/asiri-health-partners-icta-to-accelerate-sri-lankas-healthtech-startup-ecosystem-2/).
- **Government startup fund:** the Deputy Minister of Digital Economy announced a fund-of-funds with government seed capital, targeted for January 2026. **Launch not confirmed** — [mot.gov.lk/mode.gov.lk startup fund](https://mot.gov.lk/blog/startupfund).
- **NSF Technology Development and Start-Up Grant 2026:**
  - For technology at TRL ≥ 8.
  - The team leader must be a Sri Lankan citizen resident in Sri Lanka.
  - The second window closed 30 Aug 2026.
  - Sources: [NSF call](https://www.nsf.gov.lk/index.php/en/component/content/article/32-announcements/905-call-for-applications-nsf-technology-development-and-start-up-grant-schemes-2026?Itemid=101); [fundsforNGOs](https://www2.fundsforngos.org/innovation/applications-open-nsf-technology-development-and-start-up-grant-schemes-sri-lanka/amp/).
- **ICT/BPM sector context:** exports of $1.65bn in 2025 (+8.8%). The site also lists a "Startup Sri Lanka Programme" administered by ICTA with grants and mentoring — [Investment Lanka: Technology](https://www.investmentlanka.com/technology/).
- **Acornic Ventures:** part of Acorn Group, described as "Sri Lanka's leading travel-tech venture studio" focused on travel, aviation, mobility and leisure, founded 2023. Suranjith De Fonseka is listed as COO. These are third-party directory pages — [village.ai](https://village.ai/company/acornic-ventures); [ZoomInfo](https://www.zoominfo.com/p/Suranjith-De-fonseka/1834548691).

### Inferences
- **A ~$100k raise:** this sits within LAN's typical round range. HLAB requires Sri Lankan incorporation, which supports forming a Sri Lankan Pvt Ltd first rather than a Delaware-only structure.
- **Acornic fit:** its travel and aviation focus is not a natural fit for supply-chain risk. However, logistics, aviation cargo and supplier risk for travel operators could be pitched as overlap. Treat it as mentorship rather than a likely lead investor.
- **Global credits** [background, not verified this session; check eligibility pages]:
  - AWS Activate Founders (self-funded, credits historically about $1k) and Activate Portfolio (via a partner such as an accelerator or VC, larger credits).
  - Google for Startups Cloud Program (typically requires a funded startup for top tiers).
  - Microsoft for Startups (formerly Founders Hub).
  - OpenAI and Anthropic startup credits, usually via VC or accelerator partners.
  - Supabase and Netlify credits, usually via partner perks.
  - Most require a registered company or website. Some (AWS Activate Founders, Microsoft) historically accepted pre-incorporation founders.
  - Joining a Hatch or SLASSCOM programme often unlocks partner perk bundles.
- **EDB:** the Export Development Board's support for ICT exporters (trade missions, the Sri Lanka IT/BPM brand "Island of Ingenuity" with SLASSCOM) is plausible. Specifics were not retrieved.

### Gaps
- No primary source was retrieved for:
  - EDB ICT export assistance schemes in 2026;
  - university incubators (University of Sri Jayewardenepura, Moratuwa's "Mora Ventures"/incubator, SLIIT, etc.);
  - Antler or other regional VCs actively investing in Sri Lanka in 2026;
  - current eligibility of AWS, Google, Microsoft, OpenAI, Anthropic, Supabase and Netlify startup programmes for Sri Lankan or pre-incorporation companies.
- The status of a 2026 ICTA "Startup Sri Lanka" grant call is unconfirmed.

## 8. Trademark, domain, insurance and contract templates

### Takeaway
Not researched with primary sources within the budget. The guidance below is background only and must be confirmed.

### Cited Findings
- No sources were retrieved for this section in this session.

### Inferences
- **Trademark** [background, not verified]:
  - Sri Lankan registration is through the National Intellectual Property Office (NIPO, https://www.nipo.gov.lk) under the Intellectual Property Act No. 36 of 2003.
  - Sri Lanka has been reported as acceding to the Madrid Protocol (check WIPO: https://www.wipo.int/madrid/en/members/). If it is in force, a single international application could designate the UK, EU and US based on the Sri Lankan filing.
  - Run clearance searches for "SupplyPulse" in USPTO, EUIPO, UKIPO and NIPO first. "Supply" + "Pulse" combinations are common in software.
- **Domains:**
  - .lk domains are administered by LK Domain Registry (https://www.domains.lk).
  - Owning the .com plus defensive .lk, .io or .ai helps.
  - Register domains in the company's name once it is incorporated, not a founder's.
- **Insurance:**
  - Professional indemnity / tech errors-and-omissions (E&O) cover for a risk-scoring product matters because customers could act on a wrong score.
  - Local insurers may offer professional indemnity for IT firms. International cover via platforms such as Vouch or Embroker typically requires a US entity.
  - The first-line protection is contractual: disclaimers that scores are informational and not advice, a liability cap of 12 months' fees, exclusion of consequential loss, and a no-reliance clause. Have a Sri Lankan lawyer review these.
- **Contract templates:**
  - Commonly used free sources: Bonterms Cloud Terms / Common Paper standard MSA, SLA and DPA (https://commonpaper.com, https://bonterms.com); the EU Standard Contractual Clauses (Commission Decision 2021/914); the UK IDTA addendum.
  - Adapt them to Sri Lankan governing law for local customers, and to English law or the customer's law for UK and EU customers.

### Gaps
- Not verified:
  - NIPO fees and timelines;
  - Sri Lanka's Madrid Protocol status;
  - local professional indemnity / tech E&O availability and premiums;
  - whether Sri Lankan insurers (e.g., Sri Lanka Insurance, Allianz Lanka, Fairfirst) write tech E&O for startups.
