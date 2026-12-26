/**
 * SellerMargin (2027) — Interactive UI Controller
 */
(function () {
  const eng = window.SellerMarginEngine;
  const cfg = window.SELLERMARGIN_CONFIG || { checkoutLinks: {} };

  let activeChannel = "tiktok";
  let lastScheduleC = null;

  function $(id) {
    return document.getElementById(id);
  }
  function usd(n) {
    const val = Number(n || 0);
    return (val < 0 ? "-$" : "$") + Math.abs(val).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function setChannel(ch) {
    activeChannel = ch;
    ["tiktok", "etsy", "shopify"].forEach((id) => {
      $(`ch-${id}`).classList.toggle("active", id === ch);
    });
    $("wrap-tiktok-fields").classList.toggle("hidden", ch !== "tiktok");
    $("wrap-etsy-fields").classList.toggle("hidden", ch !== "etsy");
    $("wrap-shopify-fields").classList.toggle("hidden", ch !== "shopify");
    recalcOrder();
  }

  function recalcOrder() {
    const res = eng.calculateOrderMargin({
      channel: activeChannel,
      salePrice: $("in-price").value,
      shippingCharged: $("in-ship-charged").value,
      cogs: $("in-cogs").value,
      shippingCost: $("in-ship-cost").value,
      adCostPerOrder: $("in-ad-cost").value,
      refundRatePct: $("in-refund-pct").value,
      tiktokReferralPct: $("in-tt-ref").value,
      affiliatePct: $("in-tt-aff").value,
      etsyOffsiteAdsPct: $("in-etsy-offsite").value,
      shopifyPayPct: $("in-sh-pay").value,
      federalBracketPct: $("in-tax-bracket").value,
    });

    const netEl = $("out-net-profit");
    netEl.textContent = usd(res.netProfit);
    netEl.className = `kpi-val ${res.netProfit >= 0 ? "val-pos" : "val-neg"}`;

    $("out-margin-pct").textContent = `${res.netMarginPct.toFixed(1)}%`;
    $("out-roas").textContent = res.breakEvenRoas ? `${res.breakEvenRoas.toFixed(2)}x` : "N/A";
    $("out-fees").textContent = usd(res.totalChannelFees);
    $("out-tax-reserve").textContent = usd(res.estTaxSetAside);
    $("out-after-tax").textContent = usd(res.afterTaxProfit);

    $("row-gross").textContent = usd(res.grossRevenue);
    $("row-platform").textContent = usd(res.platformFee + res.listingFee + res.paymentFee);
    $("row-affiliate").textContent = usd(res.affiliateOrOffsiteFee);
    $("row-cogs-ship").textContent = usd((Number($("in-cogs").value) || 0) + (Number($("in-ship-cost").value) || 0));
    $("row-ads-refund").textContent = usd((Number($("in-ad-cost").value) || 0) + res.refundAllowance);
    $("row-net").textContent = usd(res.netProfit);
  }

  function recalcCsv() {
    const bracket = Number($("csv-tax-bracket").value) || 12;
    const sum = eng.summarizeCsvToScheduleC($("csv-input").value, bracket);
    lastScheduleC = sum;

    $("csv-banner").innerHTML = `<strong>1099-K Tax Shield:</strong> Parsed <strong>${sum.orderCount}</strong> rows. You documented <strong>${usd(sum.totalDeductionsFrom1099K)}</strong> in legitimate deductions &amp; refunds off your Gross 1099-K (${usd(sum.line1GrossReceipts)}) — leaving true taxable Schedule C profit of <strong>${usd(sum.line31NetProfit)}</strong>.`;

    $("sc-l1").textContent = usd(sum.line1GrossReceipts);
    $("sc-l2").textContent = usd(sum.line2Returns);
    $("sc-l3").textContent = usd(sum.line3NetReceipts);
    $("sc-l4").textContent = usd(sum.line4Cogs);
    $("sc-l7").textContent = usd(sum.line7GrossIncome);
    $("sc-l8").textContent = usd(sum.line8Advertising);
    $("sc-l10").textContent = usd(sum.line10Commissions);
    $("sc-l27f").textContent = usd(sum.line27aPlatformFees);
    $("sc-l27s").textContent = usd(sum.line27aShipping);
    $("sc-l28").textContent = usd(sum.line28TotalExpenses);
    $("sc-l31").textContent = usd(sum.line31NetProfit);

    $("sc-se-tax").textContent = usd(sum.seTax);
    $("sc-fed-tax").textContent = usd(sum.estFederalTax);
    $("sc-qtr-tax").textContent = usd(sum.quarterlyEstPayment);
  }

  function exportScheduleCCsv() {
    if (!lastScheduleC) return;
    const s = lastScheduleC;
    const lines = [
      "IRS_Schedule_C_Line,Description,Amount_USD",
      `Line 1,Gross receipts or sales,${s.line1GrossReceipts}`,
      `Line 2,Returns and allowances,${s.line2Returns}`,
      `Line 3,Net receipts,${s.line3NetReceipts}`,
      `Line 4,Cost of goods sold (COGS),${s.line4Cogs}`,
      `Line 7,Gross income,${s.line7GrossIncome}`,
      `Line 8,Advertising (GMV Max / Meta / Etsy Ads),${s.line8Advertising}`,
      `Line 10,Commissions and fees (Affiliate / Offsite Ads),${s.line10Commissions}`,
      `Line 27a,Platform referral & payment processing fees,${s.line27aPlatformFees}`,
      `Line 27a,Shipping & postage labels,${s.line27aShipping}`,
      `Line 28,Total expenses,${s.line28TotalExpenses}`,
      `Line 31,Net Schedule C profit,${s.line31NetProfit}`,
      `Memo,Estimated Self-Employment Tax (15.3% x 92.35%),${s.seTax}`,
      `Memo,Estimated Quarterly Tax Payment (1040-ES),${s.quarterlyEstPayment}`,
    ];
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "SellerMargin_ScheduleC_2027_Summary.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function init() {
    $("tab-margin").addEventListener("click", () => {
      $("tab-margin").classList.add("active");
      $("tab-csv").classList.remove("active");
      $("panel-margin").classList.remove("hidden");
      $("panel-csv").classList.add("hidden");
    });
    $("tab-csv").addEventListener("click", () => {
      $("tab-csv").classList.add("active");
      $("tab-margin").classList.remove("active");
      $("panel-csv").classList.remove("hidden");
      $("panel-margin").classList.add("hidden");
      recalcCsv();
    });

    ["tiktok", "etsy", "shopify"].forEach((ch) => {
      $(`ch-${ch}`).addEventListener("click", () => setChannel(ch));
    });

    [
      "in-price", "in-ship-charged", "in-cogs", "in-ship-cost", "in-ad-cost",
      "in-refund-pct", "in-tt-ref", "in-tt-aff", "in-etsy-offsite", "in-sh-pay", "in-tax-bracket"
    ].forEach((id) => $(id).addEventListener("input", recalcOrder));

    $("csv-input").value = eng.DEMO_CSV;
    $("csv-input").addEventListener("input", recalcCsv);
    $("csv-tax-bracket").addEventListener("input", recalcCsv);
    $("btn-load-demo").addEventListener("click", () => {
      $("csv-input").value = eng.DEMO_CSV;
      recalcCsv();
    });
    $("csv-file").addEventListener("change", (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $("csv-input").value = String(reader.result || "");
        recalcCsv();
      };
      reader.readAsText(file);
    });
    $("btn-export-sc").addEventListener("click", exportScheduleCCsv);

    if (cfg.checkoutLinks.singleEngine) $("buy-single").href = cfg.checkoutLinks.singleEngine;
    if (cfg.checkoutLinks.proBundle) $("buy-pro").href = cfg.checkoutLinks.proBundle;

    setChannel("tiktok");
    recalcCsv();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
