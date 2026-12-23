# Health Consent on Hyperledger Fabric

Consent management for distributed health data sharing, built on Hyperledger Fabric.
Patients grant and revoke consent on a permissioned blockchain; each change is versioned
and every revocation emits an event that institutions can act on.

This repository is part of the project **"Access Revocation Under Heavy Load in Distributed
Health Data Sharing: Evaluating Queuing and Capacity Reservation Approaches"**
(CENG3550 Decentralized Systems & Applications, Muğla Sıtkı Koçman University).

## What is implemented

- A two-organization Fabric test network (Org1, Org2, one orderer, one channel)
- A TypeScript smart contract (`chaincode/`) that stores consent records and emits events:
  - `GrantConsent` creates a consent record or re-opens a revoked one
  - `RevokeConsent` withdraws consent and emits a `ConsentRevoked` event
  - `ReadConsent` returns the current record
- A connector service (`connector/`) that listens for these events through the Fabric Gateway,
  records the moment each revocation is received (t₁) and lists the institutions to notify
- A shell script (`scripts/env.sh`) with CLI settings and short commands for testing

Only consent records are kept on the ledger. Health data itself is never written to the blockchain.

```
Patient ──RevokeConsent──▶ Fabric (consent chaincode)
                                │  ConsentRevoked event
                                ▼
                        Connector service   ← t₁ recorded here
                                │
                                ▼
                 institutions to notify: A, B, C
```

## Consent record

| Field | Type | Description |
| --- | --- | --- |
| `patientId` | string | Patient |
| `granteeId` | string | Institution or user that receives access |
| `scope` | string | What the consent covers, e.g. `lab_results` |
| `holders` | string[] | Institutions that hold the data and must enforce the decision |
| `status` | string | `GRANTED` or `REVOKED` |
| `version` | number | Increases by 1 on every change; used by institutions to ignore stale notifications |
| `updatedAt` | string | Transaction timestamp |

Records are keyed by the composite key `consent(patientId, granteeId)`.

Both `GrantConsent` and `RevokeConsent` emit an event (`ConsentGranted` / `ConsentRevoked`) carrying
`patientId`, `granteeId`, `holders`, `version` and `txId`.

## Tested environment

| Component | Version |
| --- | --- |
| Machine | Apple M1 MacBook Air, 16 GB RAM (ARM64) |
| Node.js | 22.24.0 (installed with nvm 0.42.0) |
| npm | 10.9.9 |
| Docker Desktop | Apple Silicon build, 4 GB+ memory |
| Hyperledger Fabric | 2.5.17 |
| Fabric CA | 1.5.17 |
| fabric-nodeenv | 2.5 |

## Setup

### 1. Prerequisites

Install Git, Node.js 22 and Docker Desktop, then check:

```bash
git --version
node -v
docker run hello-world
```

### 2. Install Fabric

```bash
mkdir -p ~/fabric && cd ~/fabric
curl -sSLO https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh
chmod +x install-fabric.sh
./install-fabric.sh docker samples binary
docker pull hyperledger/fabric-nodeenv:2.5
```

The install script does not pull `fabric-nodeenv`, which runs TypeScript chaincode, so it is pulled separately.

### 3. Clone this repository into `fabric-samples`

```bash
cd ~/fabric/fabric-samples
git clone <repository-url> health-consent-fabric
```

### 4. Start the test network

```bash
cd ~/fabric/fabric-samples/test-network
./network.sh up createChannel -c mychannel -ca
```

### 5. Deploy the contract

```bash
./network.sh deployCC -ccn consent -ccp ../health-consent-fabric/chaincode -ccl typescript
```

To redeploy after a code change, increase the version and sequence:

```bash
./network.sh deployCC -ccn consent -ccp ../health-consent-fabric/chaincode -ccl typescript -ccv 1.1 -ccs 2
```

## Usage

### Load the CLI settings

`scripts/env.sh` sets the `peer` CLI to act as Org1 and defines short commands. Load it once per terminal tab:

```bash
source ~/fabric/fabric-samples/health-consent-fabric/scripts/env.sh
```

To load it automatically in every new tab:

```bash
echo 'source ~/fabric/fabric-samples/health-consent-fabric/scripts/env.sh' >> ~/.zshrc
```

### Grant, revoke and read

```bash
grant P001 DR01         # GrantConsent with scope lab_results and holders A, B, C
revoke P001 DR01        # RevokeConsent
readconsent P001 DR01   # ReadConsent
```

The full forms are also available:

```bash
invoke '{"function":"GrantConsent","Args":["P001","DR01","lab_results","[\"A\",\"B\",\"C\"]"]}'
query '{"Args":["ReadConsent","P001","DR01"]}'
```

`invoke` sends a transaction endorsed by both organizations; `query` only reads. Wait 2–3 seconds after a
transaction before reading, so it is committed. Shell functions are used instead of a variable holding the
command because zsh (the macOS default shell) does not split a variable into words.

### Run the connector service

In a separate terminal tab:

```bash
cd ~/fabric/fabric-samples/health-consent-fabric/connector
npm install
npm run build
npm start
```

It prints each event as it arrives:

```
[İZİN] 2026-12-23T07:28:33.270Z hasta=P003 izinli=DR01 sürüm=1

[İPTAL] t1=2026-12-23T07:28:40.922Z
  hasta=P003 izinli=DR01 sürüm=2
  bildirilecek kurumlar: A, B, C
  blok=17 tx=296cc438...
```

Each revocation is also appended to `connector/revocations.csv`:
`t1, patientId, granteeId, version, holders, blockNumber, txId`.

The connector connects as Org1's `User1` with the test network's credentials. t₁ is the server time at
which the event is received; Fabric only delivers chaincode events after the transaction is committed in a block.
Stop it with `Ctrl + C`.

## Test results

| # | Scenario | Expected | Result |
| --- | --- | --- | --- |
| 1 | Grant, then read | `GRANTED`, version 1 | Passed |
| 2 | Revoke, then read | `REVOKED`, version 2 | Passed |
| 3 | Grant again, then read | `GRANTED`, version 3 | Passed |
| 4 | Read a missing record | Error: no consent record | Passed |
| 5 | Revoke a missing record | Error: no consent record | Passed |
| 6 | Revoke an already revoked record | First revoke gives version 4, second returns an error | Passed |
| 7 | Connector receives events | `ConsentGranted` and `ConsentRevoked` printed with version, holders and block | Passed |

## Project structure

```
health-consent-fabric/
├── README.md
├── chaincode/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts            # exports the contract
│       ├── consent.ts          # consent record fields
│       └── consentContract.ts  # GrantConsent, RevokeConsent, ReadConsent
├── connector/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       └── app.ts              # listens for consent events, records t₁
└── scripts/
    └── env.sh                  # CLI settings and short commands
```

## Next steps

- Institution services that receive revocation notifications from the connector and block access locally
- An acknowledgement tracker to measure revocation enforcement delay (t₂ − t₁)

## Stopping the network

```bash
cd ~/fabric/fabric-samples/test-network
./network.sh down
```

This removes the channel and deployed contracts; they need to be deployed again after the next `up`.
