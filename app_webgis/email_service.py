"""
Serviço de E-mails Institucionais e Redefinição Segura de Senha do Geoportal MOVMASSA.
Envia notificações automáticas (HTML + texto puro) para:
  1. Boas-vindas com login e senha inicial ao cadastrar Agente ou Gestor;
  2. Confirmação de segurança quando a senha é alterada ou redefinida;
  3. Link seguro (token assinado de uso único, válido por 30 min) para reiniciar senha.
"""
import os
import smtplib
import hashlib
from datetime import datetime, timedelta, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from itsdangerous import URLSafeTimedSerializer, SignatureExpired, BadSignature


def _load_env_file_vars():
    """Carrega variáveis de arquivos .env locais caso não estejam no ambiente do processo."""
    loaded = {}
    base_dir = os.path.dirname(os.path.abspath(__file__))
    candidates = [
        '/home/ubuntu/movmassa/.env',
        os.path.join(base_dir, '.env'),
        os.path.join(base_dir, '..', '.env'),
    ]
    for path in candidates:
        if os.path.isfile(path):
            try:
                with open(path, 'r', encoding='utf-8') as f:
                    for raw in f:
                        line = raw.strip()
                        if not line or line.startswith('#') or '=' not in line:
                            continue
                        k, v = line.split('=', 1)
                        k = k.strip()
                        v = v.strip().strip('"').strip("'")
                        if k and k not in loaded:
                            loaded[k] = v
            except Exception:
                continue
    return loaded


def get_smtp_config():
    env_file = _load_env_file_vars()

    def _get(key, default=''):
        val = os.environ.get(key)
        if val is not None and str(val).strip() != '':
            return str(val).strip()
        return str(env_file.get(key, default)).strip()

    host = _get('SMTP_HOST', 'smtp.gmail.com')
    port_raw = _get('SMTP_PORT', '587')
    try:
        port = int(port_raw)
    except ValueError:
        port = 587
    user = _get('SMTP_USER', '')
    password = _get('SMTP_PASSWORD', '')
    from_email = _get('SMTP_FROM_EMAIL', '') or user
    from_name = _get('SMTP_FROM_NAME', 'MOVMASSA Geoportal — Defesa Civil')
    public_url = _get('PUBLIC_BASE_URL', 'https://movmassa.com.br').rstrip('/')

    return {
        'host': host,
        'port': port,
        'user': user,
        'password': password,
        'from_email': from_email,
        'from_name': from_name,
        'public_url': public_url,
        'configured': bool(host and user and password),
    }


def is_smtp_configured():
    return get_smtp_config()['configured']


def _now_brt_str():
    brt = datetime.now(timezone.utc) - timedelta(hours=3)
    return brt.strftime('%d/%m/%Y às %H:%M:%S (Horário de Brasília)')


def _pwd_fingerprint(pwd_hash):
    """Impressão digital curta do hash atual para tornar o token de uso único."""
    raw = str(pwd_hash or '')
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()[:12]


def generate_reset_token(secret_key, user_id, pwd_hash):
    serializer = URLSafeTimedSerializer(secret_key)
    payload = {'uid': int(user_id), 'fp': _pwd_fingerprint(pwd_hash)}
    return serializer.dumps(payload, salt='movmassa-password-reset-v1')


def verify_reset_token(secret_key, token, max_age=1800):
    """
    Valida assinatura e prazo do token (padrão 30 min = 1800s).
    Retorna (payload_dict, None) ou (None, mensagem_de_erro).
    """
    serializer = URLSafeTimedSerializer(secret_key)
    try:
        payload = serializer.loads(token, salt='movmassa-password-reset-v1', max_age=max_age)
        if not isinstance(payload, dict) or 'uid' not in payload:
            return None, 'Link de redefinição inválido.'
        return payload, None
    except SignatureExpired:
        return None, 'Este link de redefinição expirou (validade de 30 minutos). Solicite um novo link.'
    except BadSignature:
        return None, 'Link de redefinição inválido ou corrompido.'


def token_matches_user_password(payload, current_pwd_hash):
    return payload.get('fp') == _pwd_fingerprint(current_pwd_hash)


def _wrap_html_template(title, subtitle, body_html, base_url):
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,0.10);border:1px solid #e2e8f0;">
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 100%);padding:26px 28px;color:#ffffff;">
              <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#38bdf8;font-weight:700;margin-bottom:6px;">
                GEOPORTAL WEBGIS MOVMASSA
              </div>
              <div style="font-size:21px;font-weight:800;line-height:1.25;">{title}</div>
              <div style="font-size:13px;color:#cbd5e1;margin-top:6px;">{subtitle}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:14px;line-height:1.65;color:#1e293b;">
              {body_html}
            </td>
          </tr>
          <tr>
            <td style="background:#f8fafc;padding:18px 28px;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b;text-align:center;">
              <div><strong>MOVMASSA — Sistema de Gestão de Movimentos de Massa e Defesa Civil</strong></div>
              <div style="margin-top:4px;">Acesse o portal em <a href="{base_url}" style="color:#0284c7;text-decoration:none;">{base_url}</a></div>
              <div style="margin-top:6px;font-size:10.5px;color:#94a3b8;">Esta é uma mensagem automática de segurança. Por favor, não responda diretamente a este e-mail.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def send_email(to_email, subject, html_body, text_body):
    """
    Envia um e-mail via SMTP (STARTTLS porta 587 ou SSL porta 465).
    Retorna (True, 'ok') ou (False, 'motivo').
    """
    to_email = (to_email or '').strip()
    if not to_email or '@' not in to_email:
        return False, 'Endereço de e-mail de destino inválido.'

    cfg = get_smtp_config()
    if not cfg['configured']:
        return False, 'Servidor de e-mail (SMTP_USER / SMTP_PASSWORD) ainda não configurado na EC2.'

    msg = MIMEMultipart('alternative')
    msg['Subject'] = subject
    msg['From'] = f"{cfg['from_name']} <{cfg['from_email']}>"
    msg['To'] = to_email

    msg.attach(MIMEText(text_body, 'plain', 'utf-8'))
    msg.attach(MIMEText(html_body, 'html', 'utf-8'))

    try:
        if cfg['port'] == 465:
            with smtplib.SMTP_SSL(cfg['host'], cfg['port'], timeout=12) as server:
                server.login(cfg['user'], cfg['password'])
                server.sendmail(cfg['from_email'], [to_email], msg.as_string())
        else:
            with smtplib.SMTP(cfg['host'], cfg['port'], timeout=12) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(cfg['user'], cfg['password'])
                server.sendmail(cfg['from_email'], [to_email], msg.as_string())
        return True, 'ok'
    except Exception as e:
        print(f"[!] Erro ao enviar e-mail para {to_email}: {e}")
        return False, str(e)


def send_welcome_credentials_email(
    to_email,
    nome_completo,
    username,
    temp_password,
    role_label,
    funcao_label,
    municipio,
    uf,
    matricula,
    created_by_name,
    base_url=None
):
    cfg = get_smtp_config()
    url = (base_url or cfg['public_url']).rstrip('/')
    login_url = f"{url}/login"
    change_pwd_url = f"{url}/change_password"

    subject = "Bem-vindo ao Geoportal MOVMASSA — Suas Credenciais de Acesso"

    body_html = f"""
      <p style="margin-top:0;">Olá, <strong>{nome_completo}</strong>!</p>
      <p>
        Sua conta institucional no <strong>Geoportal MOVMASSA</strong> foi criada por
        <strong>{created_by_name}</strong>. Abaixo estão seus dados oficiais de acesso:
      </p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #0284c7;border-radius:10px;padding:16px 18px;margin:18px 0;">
        <div style="margin-bottom:6px;"><strong>Perfil / Esfera:</strong> {role_label} ({funcao_label})</div>
        <div style="margin-bottom:6px;"><strong>Jurisdição:</strong> {municipio} - {uf} | <strong>Matrícula:</strong> {matricula or 'N/A'}</div>
        <div style="margin-bottom:6px;"><strong>Login (E-mail):</strong> <code style="background:#e2e8f0;padding:2px 6px;border-radius:4px;font-size:13px;">{username}</code></div>
        <div><strong>Senha Inicial:</strong> <code style="background:#fef3c7;color:#92400e;padding:3px 8px;border-radius:4px;font-size:14px;font-weight:700;">{temp_password}</code></div>
      </div>
      <p>
        Por segurança, recomendamos que você <strong>altere sua senha</strong> assim que realizar o primeiro acesso
        (menu do seu perfil &rarr; <em>Alterar Senha</em>). Sempre que alterar ou reiniciar sua senha, você receberá
        um e-mail automático de confirmação.
      </p>
      <div style="text-align:center;margin:24px 0;">
        <a href="{login_url}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:10px;font-size:14px;">
          Acessar o Geoportal MOVMASSA
        </a>
      </div>
      <p style="font-size:12.5px;color:#64748b;margin-bottom:0;">
        Link direto para login: <a href="{login_url}" style="color:#0284c7;">{login_url}</a><br>
        Link para trocar a senha após entrar: <a href="{change_pwd_url}" style="color:#0284c7;">{change_pwd_url}</a>
      </p>
    """

    html_full = _wrap_html_template(
        "Sua conta no MOVMASSA foi criada!",
        "Credenciais iniciais de acesso — Defesa Civil",
        body_html,
        url
    )

    text_body = (
        f"Olá, {nome_completo}!\n\n"
        f"Sua conta institucional no Geoportal MOVMASSA foi criada por {created_by_name}.\n\n"
        f"Perfil / Esfera: {role_label} ({funcao_label})\n"
        f"Jurisdição: {municipio} - {uf} | Matrícula: {matricula or 'N/A'}\n"
        f"Login (E-mail): {username}\n"
        f"Senha Inicial: {temp_password}\n\n"
        f"Acesse em: {login_url}\n"
        f"Por segurança, altere sua senha após o primeiro login em: {change_pwd_url}\n"
    )
    return send_email(to_email, subject, html_full, text_body)


def send_password_changed_email(to_email, nome_completo, username, ip_origem, base_url=None, is_reset=False):
    cfg = get_smtp_config()
    url = (base_url or cfg['public_url']).rstrip('/')
    forgot_url = f"{url}/forgot_password"
    when_str = _now_brt_str()
    acao = "redefinida" if is_reset else "alterada"

    subject = f"Alerta de Segurança MOVMASSA — Sua senha foi {acao}"

    body_html = f"""
      <p style="margin-top:0;">Olá, <strong>{nome_completo}</strong>!</p>
      <p>
        Confirmamos que a senha da sua conta (<strong>{username}</strong>) no <strong>Geoportal MOVMASSA</strong>
        foi <strong>{acao} com sucesso</strong>.
      </p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-left:4px solid #16a34a;border-radius:10px;padding:14px 18px;margin:18px 0;">
        <div style="margin-bottom:5px;"><strong>Data e Hora:</strong> {when_str}</div>
        <div><strong>Endereço IP de Origem:</strong> <code>{ip_origem or 'N/A'}</code></div>
      </div>
      <p style="color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px 14px;font-size:13px;">
        <strong>Não reconhece esta alteração?</strong><br>
        Reinicie sua senha imediatamente pelo link abaixo e informe o gestor da sua Defesa Civil:
        <br><a href="{forgot_url}" style="color:#dc2626;font-weight:700;">{forgot_url}</a>
      </p>
    """

    html_full = _wrap_html_template(
        f"Sua senha foi {acao}",
        "Confirmação automática de segurança — MOVMASSA",
        body_html,
        url
    )

    text_body = (
        f"Olá, {nome_completo}!\n\n"
        f"Confirmamos que a senha da sua conta ({username}) no Geoportal MOVMASSA foi {acao} com sucesso.\n"
        f"Data e Hora: {when_str}\n"
        f"IP de Origem: {ip_origem or 'N/A'}\n\n"
        f"Se você NÃO reconhece esta alteração, reinicie sua senha imediatamente em: {forgot_url}\n"
    )
    return send_email(to_email, subject, html_full, text_body)


def send_password_reset_link_email(to_email, nome_completo, username, reset_url, requested_by=None, base_url=None):
    cfg = get_smtp_config()
    url = (base_url or cfg['public_url']).rstrip('/')
    when_str = _now_brt_str()

    if requested_by:
        origem_txt = f"O gestor <strong>{requested_by}</strong> solicitou o reinício da senha da sua conta"
        origem_plain = f"O gestor {requested_by} solicitou o reinício da senha da sua conta"
    else:
        origem_txt = "Recebemos uma solicitação para reiniciar a senha da sua conta"
        origem_plain = "Recebemos uma solicitação para reiniciar a senha da sua conta"

    subject = "MOVMASSA — Link para Reiniciar Sua Senha (válido por 30 min)"

    body_html = f"""
      <p style="margin-top:0;">Olá, <strong>{nome_completo}</strong>!</p>
      <p>
        {origem_txt} (<strong>{username}</strong>) no <strong>Geoportal MOVMASSA</strong> em {when_str}.
      </p>
      <p>Clique no botão abaixo para definir uma nova senha:</p>
      <div style="text-align:center;margin:24px 0;">
        <a href="{reset_url}" style="display:inline-block;background:#dc2626;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 28px;border-radius:10px;font-size:14px;">
          Criar Nova Senha
        </a>
      </div>
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:12px 14px;font-size:12.5px;color:#92400e;">
        <strong>Importante:</strong> este link é de <strong>uso único</strong> e expira automaticamente em <strong>30 minutos</strong>.
        Caso não tenha solicitado a redefinição, basta ignorar este e-mail — sua senha atual continuará funcionando.
      </div>
      <p style="font-size:12px;color:#64748b;margin-top:16px;word-break:break-all;">
        Se o botão não funcionar, copie e cole este link no navegador:<br>
        <a href="{reset_url}" style="color:#0284c7;">{reset_url}</a>
      </p>
    """

    html_full = _wrap_html_template(
        "Reiniciar Senha de Acesso",
        "Solicitação segura de recuperação de conta",
        body_html,
        url
    )

    text_body = (
        f"Olá, {nome_completo}!\n\n"
        f"{origem_plain} ({username}) no Geoportal MOVMASSA em {when_str}.\n\n"
        f"Acesse o link abaixo para criar uma nova senha (uso único, válido por 30 minutos):\n"
        f"{reset_url}\n\n"
        f"Se você não fez esta solicitação, ignore este e-mail.\n"
    )
    return send_email(to_email, subject, html_full, text_body)
