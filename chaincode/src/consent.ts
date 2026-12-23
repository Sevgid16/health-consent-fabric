/*
  SPDX-License-Identifier: Apache-2.0
*/

import {Object, Property} from 'fabric-contract-api';

@Object()
export class Consent {
    @Property()
    public docType?: string;

    @Property()
    public patientId: string = '';

    @Property()
    public granteeId: string = '';

    @Property()
    public scope: string = '';

    @Property('holders', 'string[]')
    public holders: string[] = [];

    @Property()
    public status: string = '';

    @Property()
    public version: number = 0;
    
    @Property()
    public updatedAt: string = '';
}
