import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Link, Preview, Text } from '@react-email/components'

interface EmailChangeEmailProps {
  siteName: string
  oldEmail: string
  email: string
  newEmail: string
  confirmationUrl: string
}

export const EmailChangeEmail = ({ siteName, oldEmail, newEmail, confirmationUrl }: EmailChangeEmailProps) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Confirme a mudança de e-mail no {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>Confirme seu novo e-mail</Heading>
        <Text style={text}>
          Você pediu para trocar o e-mail da sua conta no {siteName} de{' '}<Link href={`mailto:${oldEmail}`} style={link}>{oldEmail}</Link> para{' '}<Link href={`mailto:${newEmail}`} style={link}>{newEmail}</Link>. Clique no botão abaixo para confirmar:
        </Text>
        <Button style={button} href={confirmationUrl}>
          Confirmar mudança
        </Button>
        <Text style={footer}>Se você não pediu esta mudança, proteja sua conta trocando sua senha agora.</Text>
        <Text style={brand}><strong>Da Porteira</strong> · Da porteira para dentro</Text>
      </Container>
    </Body>
  </Html>
)

export default EmailChangeEmail

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif' }
const container = { padding: '24px 28px', maxWidth: '560px' }
const h1 = { fontSize: '22px', fontWeight: 'bold' as const, color: '#1f4d2b', margin: '0 0 20px' }
const text = { fontSize: '15px', color: '#333333', lineHeight: '1.6', margin: '0 0 22px' }
const link = { color: '#1f4d2b', textDecoration: 'underline' }
const button = { backgroundColor: '#1f4d2b', color: '#ffffff', fontSize: '15px', fontWeight: 'bold' as const, borderRadius: '8px', padding: '12px 22px', textDecoration: 'none' }
const codeStyle = { fontSize: '28px', fontWeight: 'bold' as const, letterSpacing: '6px', color: '#1f4d2b', margin: '0 0 24px' }
const footer = { fontSize: '12px', color: '#777777', lineHeight: '1.5', margin: '28px 0 0' }
const brand = { fontSize: '12px', color: '#1f4d2b', margin: '16px 0 0' }
