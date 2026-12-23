/*
 * SPDX-License-Identifier: Apache-2.0
 *
 * Bağlantı servisi: Fabric'teki izin olaylarını dinler.
 * ConsentRevoked olayını yakaladığı an t1 olarak kaydedilir.
 */

import * as grpc from '@grpc/grpc-js';
import {ChaincodeEvent, connect, hash, Identity, Signer, signers} from '@hyperledger/fabric-gateway';
import * as crypto from 'crypto';
import {promises as fs} from 'fs';
import * as path from 'path';
import {TextDecoder} from 'util';

// ---------- Ayarlar ----------
const channelName = 'mychannel';
const chaincodeName = 'consent';
const mspId = 'Org1MSP';

// Test ağındaki Org1 kimlik dosyalarının yeri.
// dist -> connector -> health-consent-fabric -> fabric-samples -> test-network
const cryptoPath = path.resolve(__dirname, '..', '..', '..', 'test-network',
    'organizations', 'peerOrganizations', 'org1.example.com');
const keyDirectoryPath = path.join(cryptoPath, 'users', 'User1@org1.example.com', 'msp', 'keystore');
const certDirectoryPath = path.join(cryptoPath, 'users', 'User1@org1.example.com', 'msp', 'signcerts');
const tlsCertPath = path.join(cryptoPath, 'peers', 'peer0.org1.example.com', 'tls', 'ca.crt');
const peerEndpoint = 'localhost:7051';
const peerHostAlias = 'peer0.org1.example.com';

// Yakalanan iptallerin yazılacağı dosya.
const logFile = path.resolve(__dirname, '..', 'revocations.csv');

const utf8Decoder = new TextDecoder();


// ---------- Fabric'e bağlanma ----------

// Org1 düğümüne şifreli (TLS) bağlantı açar.
async function newGrpcConnection(): Promise<grpc.Client> {
    const tlsRootCert = await fs.readFile(tlsCertPath);
    const tlsCredentials = grpc.credentials.createSsl(tlsRootCert);
    return new grpc.Client(peerEndpoint, tlsCredentials, {
        'grpc.ssl_target_name_override': peerHostAlias,
    });
}

// Klasördeki ilk dosyanın yolunu verir (sertifika ve anahtar dosya adları rastgele).
async function firstFile(dirPath: string): Promise<string> {
    const files = await fs.readdir(dirPath);
    if (files.length === 0) {
        throw new Error(`Klasör boş: ${dirPath}`);
    }
    return path.join(dirPath, files[0]);
}

// Kim olduğumuz: Org1'e ait User1 sertifikası.
async function newIdentity(): Promise<Identity> {
    const credentials = await fs.readFile(await firstFile(certDirectoryPath));
    return {mspId, credentials};
}

// Kimliğimizi kanıtlamak için User1'in gizli anahtarıyla imza atan nesne.
async function newSigner(): Promise<Signer> {
    const privateKeyPem = await fs.readFile(await firstFile(keyDirectoryPath));
    const privateKey = crypto.createPrivateKey(privateKeyPem);
    return signers.newPrivateKeySigner(privateKey);
}



// ---------- Olayları işleme ----------

// Sözleşmenin setEvent ile gönderdiği içeriğin yapısı.
interface ConsentEvent {
    patientId: string;
    granteeId: string;
    holders: string[];
    version: number;
    txId: string;
}

async function handleEvent(event: ChaincodeEvent): Promise<void> {
    // t1: olayın bu servise ulaştığı an (sunucu saati).
    const t1 = new Date().toISOString();
    const data = JSON.parse(utf8Decoder.decode(event.payload)) as ConsentEvent;

    if (event.eventName === 'ConsentRevoked') {
        console.log(`\n[İPTAL] t1=${t1}`);
        console.log(`  hasta=${data.patientId} izinli=${data.granteeId} sürüm=${data.version}`);
        console.log(`  bildirilecek kurumlar: ${data.holders.join(', ')}`);
        console.log(`  blok=${event.blockNumber} tx=${event.transactionId}`);

        // Sonradan analiz için dosyaya bir satır ekle.
        const line = [t1, data.patientId, data.granteeId, data.version,
            data.holders.join('|'), event.blockNumber, event.transactionId].join(',') + '\n';
        await fs.appendFile(logFile, line);
    } else if (event.eventName === 'ConsentGranted') {
        console.log(`\n[İZİN] ${t1} hasta=${data.patientId} izinli=${data.granteeId} sürüm=${data.version}`);
    } else {
        console.log(`\n[BİLİNMEYEN OLAY] ${event.eventName}`);
    }
}


// ---------- Ana akış ----------

async function main(): Promise<void> {
    const client = await newGrpcConnection();
    const gateway = connect({
        client,
        identity: await newIdentity(),
        signer: await newSigner(),
        hash: hash.sha256,
    });

    const network = gateway.getNetwork(channelName);
    const events = await network.getChaincodeEvents(chaincodeName);

    // Ctrl + C ile kapatınca bağlantıları düzgünce kapat.
    process.on('SIGINT', () => {
        console.log('\nKapatılıyor...');
        events.close();
        gateway.close();
        client.close();
        process.exit(0);
    });

    console.log(`'${chaincodeName}' sözleşmesinin olayları dinleniyor. Çıkmak için Ctrl + C.`);

    for await (const event of events) {
        await handleEvent(event);
    }
}

main().catch((error: unknown) => {
    console.error('Hata:', error);
    process.exitCode = 1;
});