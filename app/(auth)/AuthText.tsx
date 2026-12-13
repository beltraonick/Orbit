'use client'

import { useCallback, useEffect, useState } from 'react'
import { getStoredLocale, type Locale } from '@/lib/i18n/login'

// Texts of the sign-in area screens (create company, forgot / new password,
// activate client account) in the language chosen with the flags on the
// login screen (saved on this device). Keyed by the English text. Display only.
const M: Record<string, { pt: string; es: string }> = {
  'Set up your company': { pt: 'Crie sua empresa', es: 'Crea tu empresa' },
  'Create a new Orbit Constructions workspace for your business': { pt: 'Crie o espaço da sua empresa no Orbit Constructions', es: 'Crea el espacio de tu empresa en Orbit Constructions' },
  'Already have an account?': { pt: 'Já tem uma conta?', es: '¿Ya tienes una cuenta?' },
  'Sign in': { pt: 'Entrar', es: 'Iniciar sesión' },
  'You must accept the Terms of Use and Privacy Policy to continue.': { pt: 'Você precisa aceitar os Termos de Uso e a Política de Privacidade para continuar.', es: 'Debes aceptar los Términos de Uso y la Política de Privacidad para continuar.' },
  'Something went wrong. Please try again.': { pt: 'Algo deu errado. Tente de novo.', es: 'Algo salió mal. Inténtalo de nuevo.' },
  'Company Name': { pt: 'Nome da empresa', es: 'Nombre de la empresa' },
  'Your Full Name': { pt: 'Seu nome completo', es: 'Tu nombre completo' },
  'Email': { pt: 'E-mail', es: 'Correo electrónico' },
  'Preferred Language': { pt: 'Idioma preferido', es: 'Idioma preferido' },
  'Password': { pt: 'Senha', es: 'Contraseña' },
  'Min. 8 characters': { pt: 'Mín. 8 caracteres', es: 'Mín. 8 caracteres' },
  'Confirm Password': { pt: 'Confirmar senha', es: 'Confirmar contraseña' },
  '30 days free, with every feature': { pt: '30 dias grátis, com todos os recursos', es: '30 días gratis, con todas las funciones' },
  'No credit card needed. Choose a plan any time before the trial ends.': { pt: 'Não precisa de cartão. Escolha um plano quando quiser, antes do fim do teste.', es: 'No necesitas tarjeta. Elige un plan cuando quieras, antes de que termine la prueba.' },
  'I agree to the': { pt: 'Concordo com os', es: 'Acepto los' },
  'Terms of Use': { pt: 'Termos de Uso', es: 'Términos de Uso' },
  'and': { pt: 'e a', es: 'y la' },
  'Privacy Policy': { pt: 'Política de Privacidade', es: 'Política de Privacidad' },
  ', including the use of GPS location to verify clock-ins.': { pt: ', incluindo o uso da localização GPS para confirmar o ponto.', es: ', incluido el uso de la ubicación GPS para verificar las entradas.' },
  'Creating your workspace…': { pt: 'Criando sua empresa…', es: 'Creando tu empresa…' },
  'Start Free Trial': { pt: 'Começar teste grátis', es: 'Empezar prueba gratis' },
  'Reset Password': { pt: 'Redefinir senha', es: 'Restablecer contraseña' },
  'We’ll send you a link to reset your password': { pt: 'Vamos te enviar um link para criar uma nova senha', es: 'Te enviaremos un enlace para crear una nueva contraseña' },
  'Back to Sign In': { pt: 'Voltar para o login', es: 'Volver al inicio de sesión' },
  'Ask your company admin': { pt: 'Fale com o admin da sua empresa', es: 'Habla con el admin de tu empresa' },
  'Password reset by email isn’t available yet. Your company admin can set a new password for you in Employees; then sign in and change it under Profile.': { pt: 'A troca de senha por e-mail ainda não está disponível. O admin da sua empresa pode criar uma nova senha para você em Funcionários; depois entre e troque em Perfil.', es: 'El cambio de contraseña por correo aún no está disponible. El admin de tu empresa puede crear una nueva contraseña en Empleados; luego entra y cámbiala en Perfil.' },
  'Check your email': { pt: 'Confira seu e-mail', es: 'Revisa tu correo' },
  'If an account exists for that address, we sent a reset link. It expires in 1 hour.': { pt: 'Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha. Ele vale por 1 hora.', es: 'Si existe una cuenta con ese correo, enviamos un enlace para crear una nueva contraseña. Vale por 1 hora.' },
  'Email address': { pt: 'E-mail', es: 'Correo electrónico' },
  'Sending…': { pt: 'Enviando…', es: 'Enviando…' },
  'Send Reset Link': { pt: 'Enviar link', es: 'Enviar enlace' },
  'Invalid Link': { pt: 'Link inválido', es: 'Enlace no válido' },
  'This reset link is missing or invalid.': { pt: 'Esse link para nova senha está incompleto ou inválido.', es: 'Este enlace para nueva contraseña no es válido o está incompleto.' },
  'New Password': { pt: 'Nova senha', es: 'Nueva contraseña' },
  'Choose a strong password for your account': { pt: 'Escolha uma senha forte para sua conta', es: 'Elige una contraseña segura para tu cuenta' },
  'Updating…': { pt: 'Salvando…', es: 'Guardando…' },
  'Set New Password': { pt: 'Salvar nova senha', es: 'Guardar nueva contraseña' },
  'This activation link is missing or invalid. Please use the link from your invitation email.': { pt: 'Esse link de ativação está incompleto ou inválido. Use o link do e-mail de convite.', es: 'Este enlace de activación no es válido. Usa el enlace del correo de invitación.' },
  'Activate Account': { pt: 'Ativar conta', es: 'Activar cuenta' },
  'Set a password to access your client portal': { pt: 'Crie uma senha para acessar o portal do cliente', es: 'Crea una contraseña para entrar al portal del cliente' },
  'Activating…': { pt: 'Ativando…', es: 'Activando…' },
  'Language': { pt: 'Idioma', es: 'Idioma' },
}

export function useAuthTx() {
  const [locale, setLocale] = useState<Locale>('en')
  useEffect(() => { setLocale(getStoredLocale()) }, [])
  return useCallback((s: string) => (locale === 'en' ? s : M[s]?.[locale] ?? s), [locale])
}

export function AT({ s }: { s: string }) {
  const tx = useAuthTx()
  return <>{tx(s)}</>
}
