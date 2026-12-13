-- Global reference seed. Safe to run repeatedly. Demo tenant data is created by packages/db seed.
insert into notification_templates (tenant_id, code, channel, subject, body, variables)
select null, v.code, v.channel, v.subject, v.body, v.vars::jsonb
from (values
  ('credit_limit_breach','in_app','Credit limit breached','{{retailerName}} has exceeded its credit limit. Outstanding: {{balance}}.','["retailerName","balance"]'),
  ('claim_deadline','in_app','Claim deadline approaching','Claim {{claimNo}} for {{companyName}} is due on {{deadline}}.','["claimNo","companyName","deadline"]'),
  ('low_stock','in_app','Low stock alert','{{productName}} is at {{qty}} (reorder level {{reorderLevel}}).','["productName","qty","reorderLevel"]'),
  ('expiry_alert','in_app','Near-expiry stock','{{productName}} batch {{batchNo}} expires on {{expiryDate}}.','["productName","batchNo","expiryDate"]'),
  ('invoice_posted','in_app','Invoice posted','Invoice {{invoiceNo}} for {{retailerName}} posted. Amount {{total}}.','["invoiceNo","retailerName","total"]'),
  ('payment_received','in_app','Payment received','Receipt {{receiptNo}} of {{amount}} from {{retailerName}}.','["receiptNo","amount","retailerName"]'),
  ('approval_requested','in_app','Approval requested','{{title}} requires your approval.','["title"]'),
  ('cheque_bounced','in_app','Cheque bounced','Cheque {{chequeNo}} from {{retailerName}} bounced: {{reason}}.','["chequeNo","retailerName","reason"]')
) as v(code, channel, subject, body, vars)
where not exists (
  select 1 from notification_templates nt
  where nt.tenant_id is null and nt.code = v.code and nt.channel = v.channel
);
