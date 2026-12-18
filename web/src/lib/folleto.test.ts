import { describe, expect, it } from 'vitest';
import { ordenTriptico } from './folleto';

describe('orden de lectura del tríptico', () => {
  it('empieza por la portada, sigue con el interior y termina en la solapa y la contratapa', () => {
    expect(ordenTriptico(['solapa', 'contratapa', 'portada'], ['i1', 'i2', 'i3'])).toEqual(['portada', 'i1', 'i2', 'i3', 'solapa', 'contratapa']);
  });
});
