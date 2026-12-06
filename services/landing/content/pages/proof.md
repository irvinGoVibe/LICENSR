# Proof

Route `/proof`. Status `draft`. Authored by `agent`.

The page lets a visitor follow an assessed agent from the result to the evidence an external service can check. It uses the site's existing header, footer, fonts, concrete imagery and light and dark palettes.

## Opening

“A certificate you can verify.” The primary action jumps to the featured certificate. The second action jumps to its chain of evidence. The concrete seal band uses the existing theme-specific assets.

The shared section index continues the certificate band. It marks the current section as the visitor scrolls and provides direct anchors to the certificate, chain, manifest and technical evidence. On phones all four links fit in a two-by-two grid. On desktop the index stays visible while scrolling.

## Featured certificate

[`proofCase`](../proof.ts) holds the public data and source links for AX1 Crypto Sentinel, `irvin.licensr.eth`. The card presents the issuer, issue date, ERC-8004 identity and EAS UID. The assessment outcome and required result sit next to the programme, version, scope and criterion. The issuance transaction, published manifest and Verify JSON are available directly below.

The initial status shows the recorded check time. Checking again reads the same Agent Certificate by UID, updates the timestamp, chain status and manifest match, and shows an unavailable state if the request fails. An unavailable live check retains the last observed result and its timestamp. The case uses public reads only.

## Evidence chain

The guide links to the Issuer Accreditation, Master Certificate and Agent Certificate in order. Each step identifies the signer and links to its record in EAS. The manifest block explains the comparison and exposes the digest and the published JSON.

The certificate grid fills two desktop rows with an 8/4 and 5/7 split. At tablet width the status and assessment result share a row, and at phone width the reading order is linear. The guide pins only when there is room on desktop and the visitor allows motion.

## Technical evidence and Verify

Expandable sections retain the contracts and schemas, the dated EAS end-to-end run, spending guard tests, and the assessment journal. Old entry points `#contracts`, `#e2e`, `#test-runs`, `#sandbox` and `#log` lead to the related details. The final action opens Verify for other agents or issuers.

The contracts reference groups the Base chain ID, trusted address and ENS name above the contracts and certificate schemas. Copy returns the complete value, and each explorer link names its destination. The groups stack in reading order on narrow screens.

The journal switches between Passed and Failed with the same active-tab styling as the index. Visitors can switch with a pointer or the arrow keys while reading the complete log for each outcome.

Implementation [page](../../app/proof/page.tsx), [verification](../../app/proof/ProofVerification.tsx), [styles](../../app/proof/proof.module.css), [motion](../../app/proof/ProofMotion.tsx).
