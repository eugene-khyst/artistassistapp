/**
 * ArtistAssistApp
 * Copyright (C) 2023-2026  Eugene Khyst
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

import {ColorType, RHO_SIZE} from '@eugene-khyst/artistassistapp-color-mixer';
import {deleteDB, openDB} from 'idb';
import {describe, expect, it, vi} from 'vitest';

import type * as CustomColorType from '@/services/color/custom-color';
import {toCustomColorDefinition} from '@/services/color/custom-color';
import {applyMigrations} from '@/services/db/migrations';
import type {LegacyArtistAssistAppDB} from '@/services/db/schema';

vi.mock('@/services/color/custom-color', async importOriginal => {
  const actual = await importOriginal<typeof CustomColorType>();
  return {
    ...actual,
    toCustomColorDefinition: (...args: Parameters<typeof actual.toCustomColorDefinition>) => {
      if (args[0].hex === '#123456') {
        throw new Error('No reflectance found');
      }
      return actual.toCustomColorDefinition(...args);
    },
  };
});

describe('migration 008', () => {
  it('rebuilds stored custom colors and deletes a color without a reflectance curve', async () => {
    const name = `artistassistapp-migration-${crypto.randomUUID()}`;
    const db = await openDB<LegacyArtistAssistAppDB>(name, 1, {
      upgrade(db) {
        db.createObjectStore('migrations', {keyPath: 'id', autoIncrement: true});
        db.createObjectStore('custom-brands', {keyPath: 'id', autoIncrement: true});
      },
    });
    try {
      for (const migrationName of [
        '001-image-file-digest',
        '002-color-mixture-underlayer-rgb',
        '004-image-metadata',
        '005-style-image',
        '006-image-blobs',
        '007-custom-brands-is-white',
      ]) {
        await db.add('migrations', {name: migrationName, appliedAt: new Date()});
      }
      const staleRho = new Array<number>(RHO_SIZE).fill(0.5);
      const unnamed = {id: 3, name: undefined as unknown as string, hex: '#060D29'};
      await db.put('custom-brands', {
        id: 1,
        type: ColorType.OilPaint,
        name: 'My Oils',
        colors: [
          {id: 1, name: 'Cadmium Red', hex: '#C60708', rho: staleRho},
          {id: 2, name: 'Unsolvable', hex: '#123456', rho: staleRho},
          {...unnamed, rho: staleRho},
        ],
      });

      await applyMigrations(db);

      expect((await db.get('custom-brands', 1))?.colors).toEqual([
        toCustomColorDefinition({id: 1, name: 'Cadmium Red', hex: '#C60708'}, ColorType.OilPaint),
        toCustomColorDefinition(unnamed, ColorType.OilPaint),
      ]);
    } finally {
      db.close();
      await deleteDB(name);
    }
  });
});
