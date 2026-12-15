// Filet de sécurité global pour les erreurs de rendu (menace T4).
//
// Comment : si un écran plante pendant son rendu, on affiche un message neutre
// à la place de cet écran ; l'en-tête reste utilisable pour naviguer ailleurs.
// Pourquoi un message neutre : une trace technique affichée renseignerait un
// attaquant sur le code et inquiéterait l'utilisateur sans l'aider.
// Pourquoi une classe : React ne permet d'intercepter les erreurs de rendu
// qu'avec getDerivedStateFromError, réservé aux composants classe.
// L'envoi du rapport à l'API (/api/client-errors) est prévu au jalon 7.

import { Component } from 'react';
import { ErrorMessage } from './ErrorMessage.jsx';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <ErrorMessage>Une erreur est survenue, veuillez réessayer.</ErrorMessage>;
    }
    return this.props.children;
  }
}
