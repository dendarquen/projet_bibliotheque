// Schéma du corps de POST /api/auth/login.
//
// Pourquoi strictObject : un champ inattendu (ex. « role »: « bibliothecaire »)
// est refusé ; rien de ce que le client envoie ne peut influencer ses droits
// (AB4, A08).
// Pourquoi aucune règle de complexité ici : la connexion vérifie un mot de passe
// existant ; la longueur minimale (12) s'appliquera à sa DÉFINITION. Le plafond
// de 1 024 caractères évite de faire hacher un texte énorme (coût CPU, A06).

import { z } from 'zod';

export const loginSchema = z.strictObject({
  // Normalisé en minuscules, comme en base (contrainte compte_email_normalise).
  email: z
    .string({ error: 'Adresse e-mail attendue.' })
    .trim()
    .toLowerCase()
    .max(254, { error: 'Adresse e-mail trop longue.' })
    .pipe(z.email({ error: 'Adresse e-mail invalide.' })),
  password: z
    .string({ error: 'Mot de passe attendu.' })
    .min(1, { error: 'Mot de passe attendu.' })
    .max(1024, { error: 'Mot de passe trop long.' }),
});
