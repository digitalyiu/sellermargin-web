/**
 * SellerMargin (2027) — Multi-Channel E-Commerce Profit, Fee, CSV & IRS Schedule C Engine
 * Pure deterministic UMD module (runs in Browser & Node.js node:test).
 * Covers TikTok Shop, Etsy (incl. Offsite Ads), Shopify, 1099-K reconciliation & Schedule C (Lines 1-31).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.SellerMarginEngine = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  /**
   * 1) Multi-Channel Single-Order / SKU Profit & Break-Even ROAS Calculator
   */
  function calculateOrderMargin(input) {
    const channel = input.channel || "tiktok"; // "tiktok" | "etsy" | "shopify"
    const salePrice = Math.max(0, Number(input.salePrice) || 0);
    const shippingCharged = Math.max(0, Number(input.shippingCharged) || 0);
    const cogs = Math.max(0, Number(input.cogs) || 0);
    const shippingCost = Math.max(0, Number(input.shippingCost) || 0);
    const adCostPerOrder = Math.max(0, Number(input.adCostPerOrder) || 0);
    const refundRatePct = Math.max(0, Math.min(50, Number(input.refundRatePct) || 0));

    const grossRevenue = round2(salePrice + shippingCharged);
    let platformFee = 0;
    let paymentFee = 0;
    let affiliateOrOffsiteFee = 0;
    let listingFee = 0;

    if (channel === "tiktok") {
      const refRate = Number(input.tiktokReferralPct ?? 6) / 100;
      const affRate = Number(input.affiliatePct ?? 12) / 100;
      platformFee = round2(grossRevenue * refRate);
      affiliateOrOffsiteFee = round2(salePrice * affRate);
    } else if (channel === "etsy") {
      listingFee = 0.2;
      platformFee = round2(grossRevenue * 0.065);
      paymentFee = round2(grossRevenue * 0.03 + 0.25);
      const offsitePct = Number(input.etsyOffsiteAdsPct ?? 0) / 100; // 0, 12, or 15
      affiliateOrOffsiteFee = round2(grossRevenue * offsitePct);
    } else {
      // shopify
      const payPct = Number(input.shopifyPayPct ?? 2.9) / 100;
      paymentFee = round2(grossRevenue * payPct + 0.3);
    }

    const totalChannelFees = round2(listingFee + platformFee + paymentFee + affiliateOrOffsiteFee);
    const refundAllowance = round2(grossRevenue * (refundRatePct / 100));
    const totalCosts = round2(cogs + shippingCost + adCostPerOrder + totalChannelFees + refundAllowance);
    const netProfit = round2(grossRevenue - totalCosts);
    const netMarginPct = grossRevenue > 0 ? round2((netProfit / grossRevenue) * 100) : 0;
    const roiPct = cogs > 0 ? round2((netProfit / cogs) * 100) : 0;

    // Profit before ad spend -> Break-even ROAS = grossRevenue / profitBeforeAds
    const profitBeforeAds = round2(grossRevenue - (cogs + shippingCost + totalChannelFees + refundAllowance));
    const breakEvenRoas = profitBeforeAds > 0 ? round2(grossRevenue / profitBeforeAds) : null;

    // Estimated US tax reserve on positive profit (15.3% SE on 92.35% + federal bracket)
    const fedTaxPct = Math.max(0, Number(input.federalBracketPct ?? 12)) / 100;
    const seTax = netProfit > 0 ? round2(netProfit * 0.9235 * 0.153) : 0;
    const incomeTax = netProfit > 0 ? round2((netProfit - seTax * 0.5) * fedTaxPct) : 0;
    const estTaxSetAside = round2(seTax + incomeTax);
    const afterTaxProfit = round2(netProfit - estTaxSetAside);

    return {
      channel,
      grossRevenue,
      listingFee,
      platformFee,
      paymentFee,
      affiliateOrOffsiteFee,
      totalChannelFees,
      refundAllowance,
      totalCosts,
      netProfit,
      netMarginPct,
      roiPct,
      profitBeforeAds,
      breakEvenRoas,
      estTaxSetAside,
      afterTaxProfit,
    };
  }

  /**
   * 2) RFC-4180 Compliant CSV Line Parser (handles quoted commas)
   */
  function parseCsvText(csvText) {
    const cleanText = String(csvText || "").replace(/^\uFEFF/, "");
    const lines = cleanText
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n")
      .filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];

    function splitRow(line) {
      const cells = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === "," && !inQuotes) {
          cells.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    }

    const headers = splitRow(lines[0]).map((h) => h.replace(/^\uFEFF/, "").toLowerCase().replace(/\s+/g, "_"));
    const records = [];
    for (let i = 1; i < lines.length; i++) {
      const vals = splitRow(lines[i]);
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = vals[idx] ?? "";
      });
      records.push(obj);
    }
    return records;
  }

  function parseMoney(raw) {
    const str = String(raw ?? "").trim();
    const isParenNeg = /^\(.*\)$/.test(str);
    const cleaned = str.replace(/[()$,\s]/g, "");
    const num = Number(cleaned);
    if (!Number.isFinite(num)) return 0;
    return isParenNeg ? -Math.abs(num) : num;
  }

  function pickField(row, candidates) {
    const keys = Object.keys(row);
    for (const cand of candidates) {
      const match = keys.find((k) => k === cand || k.includes(cand));
      if (match !== undefined && row[match] !== "") {
        return parseMoney(row[match]);
      }
    }
    return 0;
  }

  /**
   * 3) Browser-Local Multi-Channel CSV Payout -> IRS Schedule C Rollup
   */
  function summarizeCsvToScheduleC(csvText, federalBracketPct = 12) {
    const rows = parseCsvText(csvText);
    let grossReceipts = 0; // Line 1
    let returnsAllowances = 0; // Line 2
    let cogs = 0; // Line 4
    let advertising = 0; // Line 8
    let commissions = 0; // Line 10 (Affiliate / Creator commissions)
    let platformFees = 0; // Line 17 / 27a (Referral, listing, payment processing)
    let shipping = 0; // Line 27a (Postage & fulfillment)

    for (const r of rows) {
      grossReceipts += Math.abs(pickField(r, ["gross_sales", "product_sales", "charges", "order_amount", "item_total", "gross", "order_total", "revenue", "sales", "subtotal"]));
      returnsAllowances += Math.abs(pickField(r, ["refund_amount", "refunds", "refund", "promotional_rebates", "return", "chargeback"]));
      cogs += Math.abs(pickField(r, ["cogs", "product_cost", "cost_of_goods", "sample_cost"]));
      advertising += Math.abs(pickField(r, ["ad_spend", "ads", "marketing", "gmv_max", "sponsored_products"]));
      commissions += Math.abs(pickField(r, ["affiliate_commission", "creator_commission", "offsite_ads_fee", "affiliate", "commission", "creator_fee", "offsite_ads"]));
      platformFees += Math.abs(pickField(r, ["platform_fee", "selling_fees", "total_fees", "referral_fee", "transaction_fee", "card_processing_fees", "processing_fee", "fees"]));
      shipping += Math.abs(pickField(r, ["shipping_cost", "fba_fees", "seller_shipping_fee", "postage", "fulfillment", "shipping_label"]));
    }

    grossReceipts = round2(grossReceipts);
    returnsAllowances = round2(returnsAllowances);
    cogs = round2(cogs);
    advertising = round2(advertising);
    commissions = round2(commissions);
    platformFees = round2(platformFees);
    shipping = round2(shipping);

    const netReceipts = round2(grossReceipts - returnsAllowances); // Line 3
    const grossProfit = round2(netReceipts - cogs); // Line 5 & 7
    const totalExpenses = round2(advertising + commissions + platformFees + shipping); // Line 28
    const netScheduleCProfit = round2(grossProfit - totalExpenses); // Line 31

    // IRS Self-Employment Tax & Quarterly Estimated Tax
    const seTax = netScheduleCProfit > 0 ? round2(netScheduleCProfit * 0.9235 * 0.153) : 0;
    const deductibleHalfSe = round2(seTax * 0.5);
    const estFederalTax =
      netScheduleCProfit > 0
        ? round2(Math.max(0, netScheduleCProfit - deductibleHalfSe) * (federalBracketPct / 100))
        : 0;
    const totalAnnualTaxEst = round2(seTax + estFederalTax);
    const quarterlyEstPayment = round2(totalAnnualTaxEst / 4);

    // 1099-K Tax Savings Highlight: how much taxable income was shaved off Gross 1099-K Box 1a!
    const totalDeductionsFrom1099K = round2(returnsAllowances + cogs + totalExpenses);

    return {
      orderCount: rows.length,
      line1GrossReceipts: grossReceipts,
      line2Returns: returnsAllowances,
      line3NetReceipts: netReceipts,
      line4Cogs: cogs,
      line7GrossIncome: grossProfit,
      line8Advertising: advertising,
      line10Commissions: commissions,
      line27aPlatformFees: platformFees,
      line27aShipping: shipping,
      line28TotalExpenses: totalExpenses,
      line31NetProfit: netScheduleCProfit,
      seTax,
      estFederalTax,
      totalAnnualTaxEst,
      quarterlyEstPayment,
      totalDeductionsFrom1099K,
    };
  }

  const DEMO_CSV = [
    "date,channel,order_id,gross_sales,refund,cogs,platform_fee,affiliate_commission,ad_spend,shipping_cost",
    "2026-10-04,TikTok Shop,TT-9012,1840.00,92.00,460.00,110.40,220.80,185.00,145.00",
    "2026-10-19,Etsy,ET-4410,1260.00,45.00,315.00,124.20,151.20,90.00,112.00",
    "2026-11-08,TikTok Shop,TT-9388,3420.00,171.00,855.00,205.20,410.40,340.00,268.00",
    "2026-11-26,Shopify,SH-2091,2150.00,60.00,537.50,68.35,0.00,310.00,165.00",
    "2026-12-12,TikTok Shop,TT-9841,4280.00,214.00,1070.00,256.80,513.60,420.00,335.00",
    "2026-12-20,Etsy,ET-4982,1980.00,58.00,495.00,192.40,237.60,145.00,158.00",
  ].join("\n");

  /**
   * 4) 2026/2027 IRS Schedule SE, Permanent 20% QBI, Mileage (72.5c/76c/76.5c) & Simplified Home Office Estimator
   */
  function calculate2027SelfEmploymentTax(input) {
    const taxYear = String(input.taxYear || "2027"); // "2026" | "2027"
    const filingStatus = input.filingStatus || "single"; // "single" | "mfj"
    const netProfitBeforeExtras = Math.max(0, Number(input.netProfitBeforeExtras) || 0);
    const milesH1 = Math.max(0, Number(input.milesH1) || 0); // 2026 Jan-Jun (72.5c) or 2027 total miles (76.5c)
    const milesH2 = Math.max(0, Number(input.milesH2) || 0); // 2026 Jul-Dec (76.0c)
    const homeOfficeSqFt = Math.max(0, Math.min(300, Number(input.homeOfficeSqFt) || 0));
    const federalBracketPct = Math.max(0, Math.min(37, Number(input.federalBracketPct ?? 22) || 0));

    const mileageDeduction =
      taxYear === "2026"
        ? round2(milesH1 * 0.725 + milesH2 * 0.76)
        : round2((milesH1 + milesH2) * 0.765);
    const homeOfficeDeduction = round2(homeOfficeSqFt * 5);
    const extraDeductions = round2(mileageDeduction + homeOfficeDeduction);

    const adjustedScheduleCProfit = round2(Math.max(0, netProfitBeforeExtras - extraDeductions));
    const seTaxBase = round2(adjustedScheduleCProfit * 0.9235);
    const ssWageBaseCap = taxYear === "2026" ? 184500 : 192300;
    const socialSecurityTax = round2(Math.min(seTaxBase, ssWageBaseCap) * 0.124);
    const medicareTax = round2(seTaxBase * 0.029);
    const addlMedicareThreshold = filingStatus === "mfj" ? 250000 : 200000;
    const additionalMedicareTax = round2(Math.max(0, seTaxBase - addlMedicareThreshold) * 0.009);
    const totalSeTax = round2(socialSecurityTax + medicareTax + additionalMedicareTax);
    const deductibleHalfSeTax = round2(totalSeTax * 0.5);

    // Permanent Section 199A QBI deduction under OBBBA: 20% of (Net Profit - 1/2 SE Tax), min $400 floor if >= $1,000 QBI
    const qbiIncomeBase = round2(Math.max(0, adjustedScheduleCProfit - deductibleHalfSeTax));
    let qbiDeduction = round2(qbiIncomeBase * 0.2);
    if (qbiIncomeBase >= 1000 && qbiDeduction < 400) {
      qbiDeduction = 400;
    }

    const estTaxableBusinessIncome = round2(Math.max(0, qbiIncomeBase - qbiDeduction));
    const estFederalIncomeTax = round2(estTaxableBusinessIncome * (federalBracketPct / 100));
    const totalEstimatedFederalTax = round2(totalSeTax + estFederalIncomeTax);
    const quarterly1040Es = round2(totalEstimatedFederalTax / 4);

    return {
      taxYear,
      ssWageBaseCap,
      mileageDeduction,
      homeOfficeDeduction,
      extraDeductions,
      adjustedScheduleCProfit,
      seTaxBase,
      socialSecurityTax,
      medicareTax,
      additionalMedicareTax,
      totalSeTax,
      deductibleHalfSeTax,
      qbiDeduction,
      estTaxableBusinessIncome,
      estFederalIncomeTax,
      totalEstimatedFederalTax,
      quarterly1040Es,
    };
  }

  return {
    round2,
    calculateOrderMargin,
    parseCsvText,
    summarizeCsvToScheduleC,
    calculate2027SelfEmploymentTax,
    DEMO_CSV,
  };
});

