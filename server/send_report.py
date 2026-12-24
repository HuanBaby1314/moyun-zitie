#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
墨韵字帖 - 每日 20:00 反馈汇总邮件
读取 feedback.json 中 status=new 的条目，汇总为一封 HTML 邮件，
通过第三方 SMTP（QQ 邮箱 SSL 465）发送到站长邮箱；发送成功后标记为 sent。
零第三方依赖，兼容 Python 3.6。由 crontab 每天 20:00 调用。
"""
import os
import json
import time
import smtplib
import ssl
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.header import Header
from email.utils import formataddr

BASE = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(BASE, 'data', 'feedback.json')
CONFIG_FILE = os.path.join(BASE, 'config.json')
STATE_FILE = os.path.join(BASE, 'data', 'mail_state.json')  # 记录上次发送日期，防重复

TYPE_NAME = {'suggestion': '用户建议', 'wish': '功能许愿'}


def load_json(path, default):
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path, obj):
    d = os.path.dirname(path)
    if d and not os.path.isdir(d):
        os.makedirs(d)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def esc(s):
    return (str(s).replace('&', '&amp;').replace('<', '&lt;')
            .replace('>', '&gt;').replace('"', '&quot;'))


def build_email(new_items, all_items):
    sug = [x for x in new_items if x.get('type') == 'suggestion']
    wish = [x for x in new_items if x.get('type') == 'wish']
    total = len(all_items)
    today = time.strftime('%Y-%m-%d %H:%M')

    def rows(items, color):
        if not items:
            return ''
        out = []
        for x in items:
            contact = x.get('contact') or '（未留）'
            out.append(
                '<tr><td style="border-bottom:1px solid #eee;padding:10px 6px;vertical-align:top;">'
                '<div style="font-size:15px;color:#222;line-height:1.6;">%s</div>'
                '<div style="font-size:12px;color:#888;margin-top:6px;">%s · 联系方式：%s · IP：%s</div>'
                '</td></tr>' % (esc(x.get('content', '')), esc(x.get('time', '')),
                                esc(contact), esc(x.get('ip', '')))
            )
        return ''.join(out)

    html = """<div style="font-family:-apple-system,'PingFang SC',Arial,sans-serif;max-width:680px;margin:auto;color:#333;">
      <div style="background:#b23a2e;color:#fff;padding:18px 22px;border-radius:10px 10px 0 0;">
        <h2 style="margin:0;font-size:20px;">墨韵字帖 · 用户反馈日报</h2>
        <div style="font-size:13px;opacity:.9;margin-top:6px;">%s 汇总 · 本次新增 %d 条（建议 %d / 许愿 %d）· 累计 %d 条</div>
      </div>
      <div style="padding:18px 22px;background:#fff;border:1px solid #eee;border-top:0;border-radius:0 0 10px 10px;">
        <h3 style="font-size:16px;color:#b23a2e;margin:6px 0;">💡 功能许愿（%d）</h3>
        <table style="width:100%%;border-collapse:collapse;">%s</table>
        <h3 style="font-size:16px;color:#3a7d44;margin:22px 0 6px;">📝 用户建议（%d）</h3>
        <table style="width:100%%;border-collapse:collapse;">%s</table>
        <p style="font-size:12px;color:#999;margin-top:24px;border-top:1px solid #f0f0f0;padding-top:12px;">
          本邮件由服务器定时任务自动发送（每天 20:00）。仅汇总尚未发送过的新反馈。</p>
      </div>
    </div>""" % (
        today, len(new_items), len(sug), len(wish), total,
        len(wish), rows(wish, '#b23a2e'),
        len(sug), rows(sug, '#3a7d44'),
    )

    text_lines = ['墨韵字帖 用户反馈日报 %s' % today,
                  '本次新增 %d 条，累计 %d 条' % (len(new_items), total), '']
    for x in new_items:
        text_lines.append('[%s] %s （%s / 联系：%s）' % (
            TYPE_NAME.get(x.get('type'), '反馈'), x.get('content', ''),
            x.get('time', ''), x.get('contact') or '未留'))
    return html, '\n'.join(text_lines)


def main():
    cfg = load_json(CONFIG_FILE, {})
    smtp_cfg = cfg.get('smtp', {})
    host = smtp_cfg.get('host', 'smtp.qq.com')
    port = int(smtp_cfg.get('port', 465))
    user = smtp_cfg.get('user', '')
    password = smtp_cfg.get('password', '')
    to_addr = cfg.get('notify_email', '') or smtp_cfg.get('user', '')
    from_name = cfg.get('from_name', '墨韵字帖')

    if not user or not password:
        print('[ERROR] config.json 缺少 smtp.user / smtp.password')
        return 1
    if not to_addr:
        print('[ERROR] config.json 缺少 notify_email')
        return 1

    items = load_json(DATA_FILE, [])
    new_items = [x for x in items if x.get('status') == 'new']
    if not new_items:
        print('[INFO] 无新反馈，跳过发送。累计 %d 条。' % len(items))
        return 0

    # 防止同一天 cron 被重复触发导致重复发信：记录上次发送覆盖到的最新 id + 日期
    state = load_json(STATE_FILE, {})
    today = time.strftime('%Y-%m-%d')
    if state.get('date') == today and state.get('ids'):
        known = set(state['ids'])
        new_items = [x for x in new_items if x.get('id') not in known]
        if not new_items:
            print('[INFO] 今天已发送过且无更新的反馈，跳过。')
            return 0

    html, text = build_email(new_items, items)
    msg = MIMEMultipart('alternative')
    msg['Subject'] = Header('【墨韵字帖】用户反馈日报 %s（新增 %d 条）' % (today, len(new_items)), 'utf-8')
    msg['From'] = formataddr((str(Header(from_name, 'utf-8')), user))
    msg['To'] = to_addr
    msg.attach(MIMEText(text, 'plain', 'utf-8'))
    msg.attach(MIMEText(html, 'html', 'utf-8'))

    try:
        context = ssl.create_default_context()
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=30, context=context)
        else:
            server = smtplib.SMTP(host, port, timeout=30)
            server.starttls(context=context)
        server.login(user, password)
        server.sendmail(user, [to_addr], msg.as_string())
        server.quit()
    except Exception as e:
        print('[ERROR] 邮件发送失败：%r' % (e,))
        return 2

    # 发送成功：标记这些条目为 sent，并记录已发送 id（防止当天重复）
    sent_ids = set(x.get('id') for x in items if x.get('status') == 'sent')
    for x in new_items:
        sent_ids.add(x.get('id'))
    for x in items:
        if x.get('id') in sent_ids:
            x['status'] = 'sent'
    save_json(DATA_FILE, items)
    save_json(STATE_FILE, {'date': today, 'ids': [x.get('id') for x in new_items],
                           'time': time.strftime('%Y-%m-%d %H:%M:%S')})
    print('[OK] 已发送 %d 条反馈到 %s' % (len(new_items), to_addr))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
