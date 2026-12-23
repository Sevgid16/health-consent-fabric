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

Only consent records are kept on the ledger. Health data itself is never written to the blockchain.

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

Run these in `test-network`, in the same terminal window.

Set the CLI to act as Org1:

```bash
export PATH=${PWD}/../bin:$PATH
export FABRIC_CFG_PATH=$PWD/../config/
export CORE_PEER_TLS_ENABLED=true
export CORE_PEER_LOCALMSPID=Org1MSP
export CORE_PEER_TLS_ROOTCERT_FILE=${PWD}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt
export CORE_PEER_MSPCONFIGPATH=${PWD}/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp
export CORE_PEER_ADDRESS=localhost:7051
```

Define a helper for transactions (endorsed by both organizations):

```bash
invoke() {
  peer chaincode invoke -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com --tls \
    --cafile "${PWD}/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem" \
    -C mychannel -n consent \
    --peerAddresses localhost:7051 --tlsRootCertFiles "${PWD}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "${PWD}/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt" \
    -c "$1"
}
```

A shell function is used instead of a variable because zsh (the macOS default shell) does not split a variable into words.

Grant, revoke and read:

```bash
invoke '{"function":"GrantConsent","Args":["P001","DR01","lab_results","[\"A\",\"B\",\"C\"]"]}'
invoke '{"function":"RevokeConsent","Args":["P001","DR01"]}'
peer chaincode query -C mychannel -n consent -c '{"Args":["ReadConsent","P001","DR01"]}'
```

Wait 2–3 seconds after an `invoke` before reading, so the transaction is committed.

## Test results

| # | Scenario | Expected | Result |
| --- | --- | --- | --- |
| 1 | Grant, then read | `GRANTED`, version 1 | Passed |
| 2 | Revoke, then read | `REVOKED`, version 2 | Passed |
| 3 | Grant again, then read | `GRANTED`, version 3 | Passed |
| 4 | Read a missing record | Error: no consent record | Passed |
| 5 | Revoke a missing record | Error: no consent record | Passed |
| 6 | Revoke an already revoked record | First revoke gives version 4, second returns an error | Passed |

## Project structure

```
health-consent-fabric/
├── README.md
└── chaincode/
    ├── package.json
    ├── tsconfig.json
    └── src/
        ├── index.ts            # exports the contract
        ├── consent.ts          # consent record fields
        └── consentContract.ts  # GrantConsent, RevokeConsent, ReadConsent
```

## Next steps

- Connector service (TypeScript, Fabric Gateway) that listens for `ConsentRevoked` events and records the moment each revocation is received (t₁)
- Institution services and an acknowledgement tracker to measure revocation enforcement delay (t₂ − t₁)

## Stopping the network

```bash
cd ~/fabric/fabric-samples/test-network
./network.sh down
```

This removes the channel and deployed contracts; they need to be deployed again after the next `up`.
