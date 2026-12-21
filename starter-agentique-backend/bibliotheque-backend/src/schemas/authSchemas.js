// Schéma du corps de POST /api/auth/login.
//
// Pourquoi strictObject : un champ inattendu (ex. « role »: « bibliothecaire »)
// est refusé ; rien de ce que le client envoie ne peut influencer ses droits
// (AB4, A08).
// Pourquoi aucune règle de complexité ici : la connexion vérifie un mot de passe
// existant ; la longueur minimale (12) s'appliquera à sa DÉFINITION. Le plafond
// de 1 024 caractères évite de faire hacher un texte énorme (coût CPU, A06).

import { z } from 'zod';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '../security/password.js';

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

// Corps de POST /api/auth/password (audit OWASP, 7.4).
// Pourquoi seulement une longueur minimale : la longueur protège mieux que des
// règles de complexité, qui poussent vers des mots de passe prévisibles
// (« Motdepasse1! ») ; un gestionnaire de mots de passe reste conseillé.
export const passwordChangeSchema = z
  .strictObject({
    currentPassword: z
      .string({ error: 'Mot de passe actuel attendu.' })
      .min(1, { error: 'Mot de passe actuel attendu.' })
      .max(MAX_PASSWORD_LENGTH, { error: 'Mot de passe trop long.' }),
    newPassword: z
      .string({ error: 'Nouveau mot de passe attendu.' })
      .min(MIN_PASSWORD_LENGTH, { error: `Au moins ${MIN_PASSWORD_LENGTH} caractères.` })
      .max(MAX_PASSWORD_LENGTH, { error: 'Mot de passe trop long.' }),
  })
  // Pourquoi : « changer » pour le même mot de passe garderait un mot de passe
  // provisoire, connu d'un tiers (remis sur papier), sous l'apparence d'un choix.
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ['newPassword'],
    error: "Le nouveau mot de passe doit être différent de l'actuel.",
  });

// Corps de POST /api/auth/login/mfa : code à 6 chiffres du téléphone, ou code
// de secours (« ABCDE-FGHJK », espaces et tirets tolérés). Borne courte : rien
// d'autre n'a à transiter ici.
export const mfaLoginSchema = z.strictObject({
  code: z
    .string({ error: 'Code attendu.' })
    .trim()
    .min(6, { error: 'Code attendu.' })
    .max(20, { error: 'Code trop long.' }),
});

// Corps de POST /api/auth/mfa/confirm : le premier code du téléphone.
export const mfaConfirmSchema = z.strictObject({
  code: z.string({ error: 'Code attendu.' }).trim().regex(/^\d{6}$/, { error: 'Code à 6 chiffres attendu.' }),
});
