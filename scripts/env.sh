# Fabric test ağı için ortam ayarları ve kısayollar.
# Kullanım: source ~/fabric/fabric-samples/health-consent-fabric/scripts/env.sh

TN="$HOME/fabric/fabric-samples/test-network"

export PATH="$TN/../bin:$PATH"
export FABRIC_CFG_PATH="$TN/../config/"
export CORE_PEER_TLS_ENABLED=true
export CORE_PEER_LOCALMSPID=Org1MSP
export CORE_PEER_TLS_ROOTCERT_FILE="$TN/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
export CORE_PEER_MSPCONFIGPATH="$TN/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp"
export CORE_PEER_ADDRESS=localhost:7051

# Yazma işlemi: iki kuruluşun onayıyla.
invoke() {
  peer chaincode invoke -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com --tls \
    --cafile "$TN/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem" \
    -C mychannel -n consent \
    --peerAddresses localhost:7051 --tlsRootCertFiles "$TN/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "$TN/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt" \
    -c "$1"
}

# Okuma işlemi.
query() {
  peer chaincode query -C mychannel -n consent -c "$1"
}

# Kısayollar: grant P001 DR01 / revoke P001 DR01 / readconsent P001 DR01
grant() {
  invoke '{"function":"GrantConsent","Args":["'"$1"'","'"$2"'","lab_results","[\"A\",\"B\",\"C\"]"]}'
}
revoke() {
  invoke '{"function":"RevokeConsent","Args":["'"$1"'","'"$2"'"]}'
}
readconsent() {
  query '{"Args":["ReadConsent","'"$1"'","'"$2"'"]}'
}

echo "Fabric ayarları yüklendi (Org1). Komutlar: grant, revoke, readconsent, invoke, query"
