// Filet de sécurité global pour les erreurs de rendu (menace T4).
//
// Comment : si un écran plante pendant son rendu, on affiche un message neutre
// à la place de cet écran ; l'en-tête reste utilisable pour naviguer ailleurs.
// Pourquoi un message neutre : une trace technique affichée renseignerait un
// attaquant sur le code et inquiéterait l'utilisateur sans l'aider.
// Pourquoi une classe : React ne permet d'intercepter les erreurs de rendu
// qu'avec getDerivedStateFromError, réservé aux composants classe.
// Le rapport envoyé à l'API (/api/client-errors) ne contient qu'un message
// nettoyé et le chemin de la page (src/api/errorReporter.js).

import { Component } from 'react';
import { reportError } from '../api/errorReporter.js';
import { ErrorMessage } from './ErrorMessage.jsx';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  // Signale l'erreur au serveur pour diagnostic ; l'utilisateur, lui, ne voit
  // que le message neutre.
  componentDidCatch(error) {
    reportError(error);
  }

  render() {
    if (this.state.hasError) {
      return <ErrorMessage>Une erreur est survenue, veuillez réessayer.</ErrorMessage>;
    }
    return this.props.children;
  }
}
