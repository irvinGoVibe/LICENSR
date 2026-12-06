---
status: draft
authored_by: agent
---

# acceptor-gate

Привратник акцептора: пускает агента к платному API только с действующим сертификатом Licensr,
предъявленным подписанным запросом. Для x402 проверка идёт до ответа `402`: агент без сертификата
не видит счёт. Реализует порядок проверки из
[контракта предъявления](../../internal/wiki/architecture/contracts/presentation-signatures.md#проверка-у-акцептора)
для [FEAT-0004](../../internal/wiki/product/features/feat-0004-certificate-consumption.md).

Состояние: пилот, работает локально, не выкачен. Bun, TypeScript, viem.

## Запуск

```bash
bun install
bun test            # 18 тестов: каждый код отказа, допуск, 402, оплата, повтор и подмена платежа
bun run typecheck
bun run demo        # четыре агента против живого API https://licensr.evallens.io
AGENT_PRIVATE_KEY=0x… CERT_UID=0x… bun run demo   # плюс агент с сертификатом: допуск, 402, оплата, 200
```

`bun run demo` поднимает демо-акцептор на `http://localhost:4402/report` и прогоняет:

| # | Агент | Ответ |
|---|---|---|
| 1 | Без сертификата | `401 signature_missing` и требования акцептора |
| 2 | С отозванным сертификатом из Base mainnet | `403 revoked` |
| 3 | С чужим действующим UID, подписал своим ключом | `403 key_mismatch` |
| 4 | С собственным действующим сертификатом | `402`, затем после оплаты `200` |

Для шага 4 нужен ключ держателя сертификата (`recipient` в Agent Certificate). Без него шаг пропускается.

## Как работает

```
агент ── GET /report ─────────────────────────► акцептор
         Licensr-Certificate: <UID>               1–5  подпись RFC 9421: заголовки, digest, свежесть, повтор, ключ
         Signature-Input / Signature              6    GET /certificates/<UID>/verify → valid?
                                                  7    presentationKey сертификата = ключ подписи?
                                                  8    политика: эмитенты, Master Certificate, оценки
      ◄── 401/403/503 с кодом и требованиями  или  402 PAYMENT-REQUIRED
агент ── тот же GET, новая подпись + PAYMENT-SIGNATURE ──►  те же 8 шагов, затем проверка платежа
      ◄── 200 PAYMENT-RESPONSE, Licensr-Admission
```

| Файл | Что делает |
|---|---|
| `src/gate.ts` | `createGate({ verifier, policy })`: восемь проверок по порядку, первый провал останавливает |
| `src/signature.ts` | RFC 9421: разбор `Signature-Input`, signature base, `Content-Digest`, `keyid` |
| `src/verifier.ts` | Клиент `GET /certificates/:uid/verify` с таймаутом |
| `src/acceptor.ts` | Демо-сервис x402: привратник, затем `402` и проверка платежа |
| `src/agent.ts` | Сторона агента: подпись запроса и оплата счёта |
| `scripts/demo.ts` | Сценарий для записи демо |

Подключение к своему сервису:

```ts
import { createGate, denialResponse } from "./src/gate";
import { httpVerifier } from "./src/verifier";

const gate = createGate({
  verifier: httpVerifier("https://licensr.evallens.io"),
  policy: { trustedIssuers: ["0x…"], minResults: { pays_once: 1 } },
});

const verdict = await gate.check(request);
if (!verdict.ok) return denialResponse(verdict, gate.requirements());
// verdict.certificate: статус, эмитент, оценки — дальше обычный x402
```

## Допущения пилота

- Подпись: EIP-191 `personal_sign` над signature base RFC 9421, 65 байт в `Signature` как sf-binary.
  ERC-8128 ещё черновик, формат сверить при его принятии.
- Неизвестный UID (`404` от API) отклоняется как `403 invalid_chain`.
- API Licensr недоступен: `503 verification_unavailable` с `Retry-After: 30`, допуск откладывается.
- Пара `keyid` + `nonce` резервируется до проверки подписи и снимается, если подпись неверна; хранится в памяти процесса.
  Несколько экземпляров сервиса требуют общего хранилища.
- Требования в ответах отказа: JSON-поле `requirements`. Формат не согласован, см. вопрос
  `requirements-format` в FEAT-0004.
- Демо-платёж проверяется офлайн (подпись EIP-3009, сумма, получатель, срок, одноразовость),
  USDC в Base Sepolia, в сеть ничего не отправляется. Заголовок `PAYMENT-SIGNATURE` подписью предъявления не покрыт.
- Квитанции акцептора и сигнал эмитенту (DOC-0016, PR #55) не подключены.
