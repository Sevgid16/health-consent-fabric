/*
 * SPDX-License-Identifier: Apache-2.0
 */

import {Context, Contract, Info, Returns, Transaction} from 'fabric-contract-api';
import stringify from 'json-stringify-deterministic';
import sortKeysRecursive from 'sort-keys-recursive';
import {Consent} from './consent';


const GRANTED = 'GRANTED';
const REVOKED = 'REVOKED';


// ---------- Yardımcı fonksiyonlar ----------

// Hasta + izin verilen taraf çiftinden tek bir anahtar üretir.
function consentKey(ctx: Context, patientId: string, granteeId: string): string {
    return ctx.stub.createCompositeKey('consent', [patientId, granteeId]);
}

// Kaydı okur. Kayıt yoksa undefined döner.
async function getConsent(ctx: Context, key: string): Promise<Consent | undefined> {
    const data = await ctx.stub.getState(key);
    if (!data || data.length === 0) {
        return undefined;
    }
    return JSON.parse(Buffer.from(data).toString('utf8')) as Consent;
}

// Kaydı deftere yazar. Alanlar her zaman aynı sırada yazılır.
async function putConsent(ctx: Context, key: string, consent: Consent): Promise<void> {
    await ctx.stub.putState(key, Buffer.from(stringify(sortKeysRecursive(consent))));
}

// İşlemin zaman damgası. Date.now() kullanılmaz.
function txTime(ctx: Context): string {
    const ts = ctx.stub.getTxTimestamp();
    const millis = Number(ts.seconds.toString()) * 1000 + Math.floor(ts.nanos / 1e6);
    return new Date(millis).toISOString();
}

// Boş metin gelirse hata verir.
function requireText(value: string, name: string): void {
    if (!value || value.trim() === '') {
        throw new Error(`${name} boş olamaz`);
    }
}

// '["A","B","C"]' metnini diziye çevirir ve kontrol eder.
function parseHolders(holdersJson: string): string[] {
    let holders: unknown;
    try {
        holders = JSON.parse(holdersJson);
    } catch {
        throw new Error('holders geçerli bir JSON dizisi olmalı, örnek: ["A","B","C"]');
    }
    if (!Array.isArray(holders) || holders.length === 0 ||
        !holders.every((h) => typeof h === 'string' && h.trim() !== '')) {
        throw new Error('holders boş olmayan metinlerden oluşan bir dizi olmalı');
    }
    return holders as string[];
}

@Info({title: 'ConsentContract', description: 'Consent management for health data sharing'})
export class ConsentContract extends Contract {

    

        // İzin verir ya da geri çekilmiş izni yeniden açar.
    // Kayıt yoksa sürüm 1 ile oluşturulur, varsa sürüm 1 artar.
    @Transaction()
    @Returns('string')
    public async GrantConsent(ctx: Context, patientId: string, granteeId: string,
        scope: string, holdersJson: string): Promise<string> {
        requireText(patientId, 'patientId');
        requireText(granteeId, 'granteeId');
        requireText(scope, 'scope');
        const holders = parseHolders(holdersJson);

        const key = consentKey(ctx, patientId, granteeId);
        const existing = await getConsent(ctx, key);

        const consent: Consent = {
            docType: 'consent',
            patientId,
            granteeId,
            scope,
            holders,
            status: GRANTED,
            version: existing ? existing.version + 1 : 1,
            updatedAt: txTime(ctx),
        };
        await putConsent(ctx, key, consent);

        // Kurumlar yeniden verilen izni de öğrenmeli, yoksa önceki iptal
        // yüzünden erişim kapalı kalır.
        ctx.stub.setEvent('ConsentGranted', Buffer.from(JSON.stringify({
            patientId, granteeId, holders, version: consent.version, txId: ctx.stub.getTxID(),
        })));

        return JSON.stringify(consent);
    }
    // Kaydı okur. Defteri değiştirmediği için false ile işaretli.
    @Transaction(false)
    @Returns('string')
    public async ReadConsent(ctx: Context, patientId: string, granteeId: string): Promise<string> {
        requireText(patientId, 'patientId');
        requireText(granteeId, 'granteeId');

        const existing = await getConsent(ctx, consentKey(ctx, patientId, granteeId));
        if (!existing) {
            throw new Error(`${patientId} hastasının ${granteeId} için izin kaydı yok`);
        }
        return JSON.stringify(existing);
    }
    

    
   
    

        // İzni geri çeker, sürümü 1 artırır ve iptal olayını üretir.
    @Transaction()
    @Returns('string')
    public async RevokeConsent(ctx: Context, patientId: string, granteeId: string): Promise<string> {
        requireText(patientId, 'patientId');
        requireText(granteeId, 'granteeId');

        const key = consentKey(ctx, patientId, granteeId);
        const existing = await getConsent(ctx, key);
        if (!existing) {
            throw new Error(`${patientId} hastasının ${granteeId} için izin kaydı yok`);
        }
        if (existing.status === REVOKED) {
            throw new Error(`${patientId} hastasının ${granteeId} için izni zaten geri çekilmiş (sürüm ${existing.version})`);
        }

        const consent: Consent = {
            ...existing,
            status: REVOKED,
            version: existing.version + 1,
            updatedAt: txTime(ctx),
        };
        await putConsent(ctx, key, consent);

        // Bağlantı servisi bu olayı dinleyip kurumlara iletecek.
        ctx.stub.setEvent('ConsentRevoked', Buffer.from(JSON.stringify({
            patientId, granteeId, holders: consent.holders, version: consent.version, txId: ctx.stub.getTxID(),
        })));

        return JSON.stringify(consent);
    }
    
}
