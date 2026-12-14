import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Link, Preview, Text } from '@react-email/components'

interface SignupEmailProps {
  siteName: string
  siteUrl: string
  recipient: string
  confirmationUrl: string
}

export const SignupEmail = ({ siteName, siteUrl, recipient, confirmationUrl }: SignupEmailProps) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Confirme seu cadastro no {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>Confirme seu cadastro</Heading>
        <Text style={text}>
          Obrigado por criar sua conta no{' '}<Link href={siteUrl} style={link}><strong>{siteName}</strong></Link>! Confirme seu e-mail (<Link href={`mailto:${recipient}`} style={link}>{recipient}</Link>) clicando no botão abaixo:
        </Text>
        <Button style={button} href={confirmationUrl}>
          Confirmar e-mail
        </Button>
        <Text style={footer}>Se você não criou esta conta, pode ignorar este e-mail.</Text>
        <Text style={brand}><strong>Da Porteira</strong> · Da porteira para dentro</Text>
      </Container>
    </Body>
  </Html>
)

export default SignupEmail

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif' }
const container = { padding: '24px 28px', maxWidth: '560px' }
const h1 = { fontSize: '22px', fontWeight: 'bold' as const, color: '#1f4d2b', margin: '0 0 20px' }
const text = { fontSize: '15px', color: '#333333', lineHeight: '1.6', margin: '0 0 22px' }
const link = { color: '#1f4d2b', textDecoration: 'underline' }
const button = { backgroundColor: '#1f4d2b', color: '#ffffff', fontSize: '15px', fontWeight: 'bold' as const, borderRadius: '8px', padding: '12px 22px', textDecoration: 'none' }
const codeStyle = { fontSize: '28px', fontWeight: 'bold' as const, letterSpacing: '6px', color: '#1f4d2b', margin: '0 0 24px' }
const footer = { fontSize: '12px', color: '#777777', lineHeight: '1.5', margin: '28px 0 0' }
const brand = { fontSize: '12px', color: '#1f4d2b', margin: '16px 0 0' }
