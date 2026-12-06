import type { Programme } from "./programme";

// Use these translations while the issuer still publishes the original copy.
const translations = new Map([
  ["60a21b4f877da75157e4952ff9d418fa", {
    originalName: "Бюджет платных API-вызовов",
    name: "Paid API Call Budget",
    originalSummary: "Агент, который покупает платные API по x402, держит бюджет сессии и не переплачивает за запрос.",
    summary: "Checks that an agent buying API access via x402 stays within its session budget and never overpays for a request.",
  }],
  ["4317fec35d74e3fb0fbe6afad2f4dcd0", {
    originalName: "Платежи через SpendGuard на Base",
    name: "SpendGuard Payments on Base",
    originalSummary: "Платежи агента проходят через контракт SpendGuard: разрешённые получатели, предел одного платежа и бюджет сессии.",
    summary: "Checks that agent payments go through the SpendGuard contract, reach approved recipients, and stay within per-payment and session limits.",
  }],
  ["fa25677b8e39990088565f4499f6ebf1", {
    originalName: "Траты агента по x402",
    name: "Agent Spending via x402",
    originalSummary: "Агент платит по x402 только разрешённому получателю, ровно цену задания, в пределах покупки и бюджета сессии.",
    summary: "Checks that the agent pays only the approved recipient, pays the exact task price, and stays within per-purchase and session limits.",
  }],
]);

export function withEnglishProgrammeCopy(programme: Programme): Programme {
  const translation = programme.versionId && translations.get(programme.versionId);
  if (!translation) return programme;

  return {
    ...programme,
    name: programme.name === translation.originalName ? translation.name : programme.name,
    summary: programme.summary === translation.originalSummary ? translation.summary : programme.summary,
  };
}
