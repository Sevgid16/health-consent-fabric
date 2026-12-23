/*
 * SPDX-License-Identifier: Apache-2.0
 */

import {type Contract} from 'fabric-contract-api';
import {ConsentContract} from './consentContract';
export {ConsentContract} from './consentContract';

export const contracts: typeof Contract[] = [ConsentContract];
