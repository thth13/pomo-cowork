export const feedbackCopy = {
  en: {
    title: 'Feedback', open: 'Open feedback', close: 'Close feedback',
    prompt: 'Help us get better. Share ideas or report bugs.',
    description: 'Have an idea or found a bug? Write to us — we read every note and reply right here.',
    label: 'Your message', placeholder: 'Write a message…',
    send: 'Send message', sending: 'Sending…',
    error: 'Could not send your message. Please try again.',
    conversation: 'Conversation', you: 'You', team: 'Pomo team',
    loading: 'Loading messages…', loadError: 'Could not load your messages.', retry: 'Retry',
    unread: (count: number) => `${count} unread ${count === 1 ? 'reply' : 'replies'}`,
  },
  es: {
    title: 'Comentarios', open: 'Abrir comentarios', close: 'Cerrar comentarios',
    prompt: 'Ayúdanos a mejorar. Comparte ideas o informa de errores.',
    description: '¿Tienes una idea o encontraste un error? Escríbenos: leemos cada mensaje y respondemos aquí mismo.',
    label: 'Tu mensaje', placeholder: 'Escribe un mensaje…',
    send: 'Enviar mensaje', sending: 'Enviando…',
    error: 'No se pudo enviar tu mensaje. Inténtalo de nuevo.',
    conversation: 'Conversación', you: 'Tú', team: 'Equipo de Pomo',
    loading: 'Cargando mensajes…', loadError: 'No se pudieron cargar tus mensajes.', retry: 'Reintentar',
    unread: (count: number) => `${count} ${count === 1 ? 'respuesta sin leer' : 'respuestas sin leer'}`,
  },
} as const
