import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
}

export const MagicLinkEmail = ({ siteName, confirmationUrl }: MagicLinkEmailProps) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Seu link de acesso ao {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>Seu link de acesso</Heading>
        <Text style={text}>
          Clique no botão abaixo para entrar no {siteName}. Este link vale por pouco tempo.
        </Text>
        <Button style={button} href={confirmationUrl}>
          Entrar no Da Porteira
        </Button>
        <Text style={footer}>Se você não pediu este link, pode ignorar este e-mail.</Text>
        <Text style={brand}><strong>Da Porteira</strong> · Da porteira para dentro</Text>
      </Container>
    </Body>
  </Html>
)

export default MagicLinkEmail

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif' }
const container = { padding: '24px 28px', maxWidth: '560px' }
const h1 = { fontSize: '22px', fontWeight: 'bold' as const, color: '#1f4d2b', margin: '0 0 20px' }
const text = { fontSize: '15px', color: '#333333', lineHeight: '1.6', margin: '0 0 22px' }
const link = { color: '#1f4d2b', textDecoration: 'underline' }
const button = { backgroundColor: '#1f4d2b', color: '#ffffff', fontSize: '15px', fontWeight: 'bold' as const, borderRadius: '8px', padding: '12px 22px', textDecoration: 'none' }
const codeStyle = { fontSize: '28px', fontWeight: 'bold' as const, letterSpacing: '6px', color: '#1f4d2b', margin: '0 0 24px' }
const footer = { fontSize: '12px', color: '#777777', lineHeight: '1.5', margin: '28px 0 0' }
const brand = { fontSize: '12px', color: '#1f4d2b', margin: '16px 0 0' }
